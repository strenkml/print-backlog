import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { account, prints, session, user, userPermissions } from "@/db/schema";
import { MIN_PASSWORD_LENGTH, auth } from "@/lib/auth";
import {
  type Actor,
  DEFAULT_MEMBER_PERMISSIONS,
  ForbiddenError,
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
  };
}

export type CreateUserInput = {
  username: string;
  password: string;
  name: string;
  role: "admin" | "member";
  permissions?: Partial<Permissions>;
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
    await tx.delete(session).where(eq(session.userId, userId));
  });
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
