import { and, asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { account, prints, session, user, userPermissions } from "@/db/schema";
import { MIN_PASSWORD_LENGTH, auth } from "@/lib/auth";
import {
  type Actor,
  DEFAULT_MEMBER_PERMISSIONS,
  ForbiddenError,
  NotFoundError,
  type Permissions,
  ValidationError,
  can,
} from "@/server/authz";

const usernameSchema = z.string().trim().regex(/^[A-Za-z0-9_.-]{3,32}$/, "Username must be 3-32 letters, digits, _ . -");

function requireAdmin(actor: Actor) {
  if (!can(actor, "admin")) throw new ForbiddenError();
}

function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ValidationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (password.length > 128) throw new ValidationError("Password must be at most 128 characters");
}

/** Loads the acting user with permissions. Null if missing or banned. */
export async function loadActor(userId: string): Promise<Actor | null> {
  const [row] = await db
    .select({ u: user, p: userPermissions })
    .from(user)
    .leftJoin(userPermissions, eq(userPermissions.userId, user.id))
    .where(eq(user.id, userId));
  if (!row || row.u.banned) return null;
  const { userId: _omit, ...perms } = row.p ?? { userId, ...DEFAULT_MEMBER_PERMISSIONS };
  void _omit;
  return {
    id: row.u.id,
    name: row.u.name,
    role: row.u.role === "admin" ? "admin" : "member",
    permissions: perms as Permissions,
    mustChangePassword: row.u.mustChangePassword,
  };
}

export type CreateUserInput = {
  username: string;
  password: string;
  name: string;
  role: "admin" | "member";
  permissions?: Partial<Permissions>;
  /** The password is temporary: the person must replace it at first sign-in. */
  mustChangePassword?: boolean;
};

export async function createUser(actor: Actor, input: CreateUserInput): Promise<{ id: string }> {
  requireAdmin(actor);
  const parsed = usernameSchema.safeParse(input.username);
  if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message);
  checkPassword(input.password);
  const name = input.name.trim();
  if (!name) throw new ValidationError("Name is required");

  const lower = parsed.data.toLowerCase();
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.username, lower));
  if (existing) throw new ValidationError("Username already taken");

  const ctx = await auth.$context;
  const hash = await ctx.password.hash(input.password);
  const id = crypto.randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name,
      email: `${lower}@print-backlog.local`,
      emailVerified: true,
      username: lower,
      displayUsername: parsed.data,
      role: input.role,
      mustChangePassword: input.mustChangePassword ?? false,
    });
    await tx.insert(account).values({
      id: crypto.randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hash,
    });
    await tx.insert(userPermissions).values({ userId: id, ...input.permissions });
  });
  return { id };
}

export async function updatePermissions(actor: Actor, userId: string, p: Partial<Permissions>): Promise<void> {
  requireAdmin(actor);
  await db
    .insert(userPermissions)
    .values({ userId, ...p })
    .onConflictDoUpdate({ target: userPermissions.userId, set: p });
}

export async function setUserBanned(actor: Actor, userId: string, banned: boolean): Promise<void> {
  requireAdmin(actor);
  if (userId === actor.id) throw new ValidationError("You cannot disable your own account");
  await db.transaction(async (tx) => {
    await tx.update(user).set({ banned, banReason: null, banExpires: null }).where(eq(user.id, userId));
    if (banned) await tx.delete(session).where(eq(session.userId, userId));
  });
}

export async function resetPassword(actor: Actor, userId: string, newPassword: string): Promise<void> {
  requireAdmin(actor);
  checkPassword(newPassword);
  const ctx = await auth.$context;
  const hash = await ctx.password.hash(newPassword);
  await db.transaction(async (tx) => {
    await tx
      .update(account)
      .set({ password: hash, updatedAt: new Date() })
      .where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
    // A password an admin picked for someone else is temporary. Resetting your own is not.
    await tx.update(user).set({ mustChangePassword: userId !== actor.id }).where(eq(user.id, userId));
    await tx.delete(session).where(eq(session.userId, userId));
  });
}

/** Called once the person has replaced their temporary password. */
export async function clearMustChangePassword(userId: string): Promise<void> {
  await db.update(user).set({ mustChangePassword: false }).where(eq(user.id, userId));
}

export async function deleteUser(actor: Actor, userId: string): Promise<void> {
  requireAdmin(actor);
  if (userId === actor.id) throw new ValidationError("You cannot delete your own account");
  const msg = "User owns prints or has recorded activity; disable the account instead.";
  const [{ n }] = await db.select({ n: count() }).from(prints).where(eq(prints.requesterId, userId));
  if (n > 0) throw new ValidationError(msg);
  try {
    await db.delete(user).where(eq(user.id, userId));
  } catch (e) {
    const code = (e as { cause?: { code?: string } }).cause?.code;
    if (code === "23503") throw new ValidationError(msg);
    throw e;
  }
}

export type UserRow = {
  id: string;
  username: string;
  name: string;
  role: "admin" | "member";
  banned: boolean;
  /** Still on the admin-chosen temporary credential. */
  pendingSetup: boolean;
  permissions: Permissions;
  printCount: number;
  /** Total bytes of files this person has uploaded, across all prints. */
  uploadedBytes: number;
};

export async function listUsers(actor: Actor): Promise<UserRow[]> {
  requireAdmin(actor);
  const rows = await db
    .select({
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      banned: user.banned,
      mustChangePassword: user.mustChangePassword,
      p: userPermissions,
      printCount: sql<number>`(select count(*) from prints where prints.requester_id = ${user.id} and prints.deleted_at is null)::int`,
      uploadedBytes: sql<number>`(select coalesce(sum(attachments.size), 0) from attachments where attachments.uploader_id = ${user.id})::float8`,
    })
    .from(user)
    .leftJoin(userPermissions, eq(userPermissions.userId, user.id))
    .orderBy(asc(user.username));
  return rows.map((r) => {
    const { userId: _omit, ...perms } = r.p ?? { userId: r.id, ...DEFAULT_MEMBER_PERMISSIONS };
    void _omit;
    return {
      id: r.id,
      username: r.username ?? r.name,
      name: r.name,
      role: r.role === "admin" ? "admin" : "member",
      banned: Boolean(r.banned),
      pendingSetup: r.mustChangePassword,
      permissions: perms as Permissions,
      printCount: r.printCount,
      uploadedBytes: r.uploadedBytes,
    };
  });
}

export async function setUserRole(actor: Actor, userId: string, role: "admin" | "member"): Promise<void> {
  requireAdmin(actor);
  if (role !== "admin" && role !== "member") throw new ValidationError("Unknown role");
  if (userId === actor.id) throw new ValidationError("You cannot change your own role");
  const res = await db.update(user).set({ role }).where(eq(user.id, userId)).returning({ id: user.id });
  if (res.length === 0) throw new NotFoundError();
}
