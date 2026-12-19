import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { account, attachments, boardColumns, prints, session, user, userPermissions } from "@/db/schema";
import { auth } from "@/lib/auth";
import { DEFAULT_MEMBER_PERMISSIONS, type Actor, ForbiddenError, NotFoundError, ValidationError } from "@/server/authz";
import { resetDb } from "@/test/db";
import {
  createUser,
  deleteUser,
  listUsers,
  loadActor,
  resetPassword,
  clearMustChangePassword,
  setUserBanned,
  setUserRole,
  updatePermissions,
} from "./users";

const PASSWORD = "correct horse battery";

let admin: Actor;
const memberActor = (id: string): Actor => ({
  id,
  role: "member",
  permissions: DEFAULT_MEMBER_PERMISSIONS,
});

async function makeAdmin(): Promise<Actor> {
  const [u] = await db
    .insert(user)
    .values({ id: "admin1", name: "Matt", email: "matt@print-backlog.local", username: "matt", role: "admin" })
    .returning();
  return { id: u.id, role: "admin", permissions: DEFAULT_MEMBER_PERMISSIONS };
}

const newDad = (a: Actor, over: Record<string, unknown> = {}) =>
  createUser(a, { username: "Dad", password: PASSWORD, name: "Dad", role: "member", ...over });

beforeEach(async () => {
  await resetDb();
  admin = await makeAdmin();
});

describe("createUser", () => {
  it("rejects a non-admin caller", async () => {
    await expect(newDad(memberActor("x"))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("creates a member with default permissions, lowercased username and a hashed credential", async () => {
    const { id } = await newDad(admin);
    const [u] = await db.select().from(user).where(eq(user.id, id));
    expect(u.username).toBe("dad");
    expect(u.displayUsername).toBe("Dad");
    expect(u.role).toBe("member");
    const [perm] = await db.select().from(userPermissions).where(eq(userPermissions.userId, id));
    expect(perm).toMatchObject(DEFAULT_MEMBER_PERMISSIONS);
    const [acct] = await db.select().from(account).where(eq(account.userId, id));
    expect(acct.providerId).toBe("credential");
    expect(acct.password).toBeTruthy();
    expect(acct.password).not.toContain(PASSWORD);
  });

  it("applies permission overrides", async () => {
    const { id } = await newDad(admin, { permissions: { canMove: true } });
    const [perm] = await db.select().from(userPermissions).where(eq(userPermissions.userId, id));
    expect(perm.canMove).toBe(true);
    expect(perm.canViewAll).toBe(false);
  });

  it("flags the password as temporary only when asked", async () => {
    const plain = await newDad(admin);
    const temp = await newDad(admin, { username: "mom", mustChangePassword: true });
    expect((await loadActor(plain.id))?.mustChangePassword).toBe(false);
    expect((await loadActor(temp.id))?.mustChangePassword).toBe(true);
    await clearMustChangePassword(temp.id);
    expect((await loadActor(temp.id))?.mustChangePassword).toBe(false);
  });

  it("lets the new user sign in with username and password", async () => {
    await newDad(admin);
    const res = await auth.api.signInUsername({ body: { username: "dad", password: PASSWORD } });
    expect(res?.token).toBeTruthy();
  });

  it("rejects passwords shorter than 12 characters", async () => {
    await expect(newDad(admin, { password: "short" })).rejects.toThrow(/12/);
  });

  it("enforces username uniqueness case-insensitively", async () => {
    await newDad(admin);
    await expect(newDad(admin, { username: "DAD" })).rejects.toThrow();
    expect(await db.select().from(user).where(eq(user.username, "dad"))).toHaveLength(1);
  });
});

describe("loadActor", () => {
  it("returns role and permissions for a member", async () => {
    const { id } = await newDad(admin, { permissions: { canMove: true } });
    const actor = await loadActor(id);
    expect(actor).toMatchObject({ id, role: "member", permissions: { canMove: true, canViewAll: false } });
  });
  it("returns the admin with role admin", async () => {
    expect(await loadActor(admin.id)).toMatchObject({ id: admin.id, role: "admin" });
  });
  it("returns null for a missing user", async () => {
    expect(await loadActor("nope")).toBeNull();
  });
});

describe("setUserBanned", () => {
  it("rejects a non-admin caller", async () => {
    const { id } = await newDad(admin);
    await expect(setUserBanned(memberActor(id), id, true)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("kills live sessions, blocks loadActor and blocks sign-in; unban restores", async () => {
    const { id } = await newDad(admin);
    await auth.api.signInUsername({ body: { username: "dad", password: PASSWORD } });
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(1);

    await setUserBanned(admin, id, true);
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
    expect(await loadActor(id)).toBeNull();
    await expect(
      auth.api.signInUsername({ body: { username: "dad", password: PASSWORD } }),
    ).rejects.toThrow();

    await setUserBanned(admin, id, false);
    expect(await loadActor(id)).not.toBeNull();
    const res = await auth.api.signInUsername({ body: { username: "dad", password: PASSWORD } });
    expect(res?.token).toBeTruthy();
  });

  it("refuses to ban yourself", async () => {
    await expect(setUserBanned(admin, admin.id, true)).rejects.toThrow();
  });
});

describe("updatePermissions", () => {
  it("is admin only and persists changes", async () => {
    const { id } = await newDad(admin);
    await expect(updatePermissions(memberActor(id), id, { canMove: true })).rejects.toBeInstanceOf(ForbiddenError);
    await updatePermissions(admin, id, { canMove: true, canViewAll: true });
    const [perm] = await db.select().from(userPermissions).where(eq(userPermissions.userId, id));
    expect(perm).toMatchObject({ canMove: true, canViewAll: true, canCreate: true });
  });
});

describe("resetPassword", () => {
  it("replaces the password and revokes sessions", async () => {
    const { id } = await newDad(admin);
    await auth.api.signInUsername({ body: { username: "dad", password: PASSWORD } });
    await resetPassword(admin, id, "another long password");
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
    await expect(
      auth.api.signInUsername({ body: { username: "dad", password: PASSWORD } }),
    ).rejects.toThrow();
    const res = await auth.api.signInUsername({ body: { username: "dad", password: "another long password" } });
    expect(res?.token).toBeTruthy();
  });
  it("makes the new password temporary for someone else, not for yourself", async () => {
    const { id } = await newDad(admin);
    await resetPassword(admin, id, "another long password");
    expect((await loadActor(id))?.mustChangePassword).toBe(true);
    await resetPassword(admin, admin.id, "my own long password");
    expect((await loadActor(admin.id))?.mustChangePassword).toBe(false);
  });
  it("rejects short passwords and non-admins", async () => {
    const { id } = await newDad(admin);
    await expect(resetPassword(admin, id, "short")).rejects.toThrow(/12/);
    await expect(resetPassword(memberActor(id), id, "another long password")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("deleteUser", () => {
  it("blocks deleting a user who owns prints; allows one who owns none", async () => {
    const { id } = await newDad(admin);
    const [col] = await db.insert(boardColumns).values({ name: "Backlog", position: 0 }).returning();
    await db.insert(prints).values({ title: "x", columnId: col.id, position: "a0", requesterId: id });
    await expect(deleteUser(admin, id)).rejects.toThrow(/owns prints/i);
    expect(await db.select().from(user).where(eq(user.id, id))).toHaveLength(1);

    const { id: other } = await newDad(admin, { username: "other" });
    await deleteUser(admin, other);
    expect(await db.select().from(user).where(eq(user.id, other))).toHaveLength(0);
  });
  it("is admin only and refuses self-deletion", async () => {
    const { id } = await newDad(admin);
    await expect(deleteUser(memberActor(id), id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteUser(admin, admin.id)).rejects.toThrow();
  });
});

describe("listUsers", () => {
  it("rejects a non-admin caller", async () => {
    await expect(listUsers(memberActor("x"))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lists everyone with role, state, permissions and print count, never any password data", async () => {
    const { id } = await newDad(admin, { permissions: { canMove: true } });
    await setUserBanned(admin, id, true);
    const rows = await listUsers(admin);
    expect(rows.map((r) => r.username)).toEqual(["dad", "matt"]);
    const dad = rows.find((r) => r.username === "dad")!;
    expect(dad).toMatchObject({ id, name: "Dad", role: "member", banned: true, printCount: 0 });
    expect(dad.permissions).toMatchObject({ ...DEFAULT_MEMBER_PERMISSIONS, canMove: true });
    expect(JSON.stringify(rows)).not.toMatch(/password|hash/i);
  });
  it("totals the bytes each person has uploaded", async () => {
    const { id } = await newDad(admin);
    const [col] = await db.insert(boardColumns).values({ name: "Backlog", position: 0 }).returning();
    const [print] = await db.insert(prints).values({ title: "x", columnId: col.id, position: "a0", requesterId: id }).returning();
    const file = { printId: print.id, mime: "model/stl", kind: "model" as const, storagePath: "p" };
    await db.insert(attachments).values([
      { ...file, uploaderId: id, filename: "a.stl", size: 1000 },
      { ...file, uploaderId: id, filename: "b.stl", size: 2500 },
      { ...file, uploaderId: admin.id, filename: "c.stl", size: 700 },
    ]);
    const rows = await listUsers(admin);
    expect(rows.find((r) => r.id === id)?.uploadedBytes).toBe(3500);
    expect(rows.find((r) => r.id === admin.id)?.uploadedBytes).toBe(700);
  });
});

describe("setUserRole", () => {
  it("rejects a non-admin caller", async () => {
    const { id } = await newDad(admin);
    await expect(setUserRole(memberActor("x"), id, "admin")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("promotes and demotes another user", async () => {
    const { id } = await newDad(admin);
    await setUserRole(admin, id, "admin");
    expect((await db.select().from(user).where(eq(user.id, id)))[0].role).toBe("admin");
    await setUserRole(admin, id, "member");
    expect((await db.select().from(user).where(eq(user.id, id)))[0].role).toBe("member");
  });

  it("will not let you change your own role (no locking yourself out)", async () => {
    await expect(setUserRole(admin, admin.id, "member")).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects an unknown role and an unknown user", async () => {
    const { id } = await newDad(admin);
    await expect(setUserRole(admin, id, "owner" as never)).rejects.toBeInstanceOf(ValidationError);
    await expect(setUserRole(admin, "nobody", "admin")).rejects.toBeInstanceOf(NotFoundError);
  });
});
