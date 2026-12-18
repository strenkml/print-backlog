import { asc } from "drizzle-orm";
import { db } from "@/db";
import { boardColumns, user, userPermissions } from "@/db/schema";
import { seedBase } from "@/db/seed";
import type { PrintInput } from "@/lib/schemas/print";
import { type Actor, DEFAULT_MEMBER_PERMISSIONS, type Permissions } from "@/server/authz";

let counter = 0;

/** Inserts a user (+ permissions row) and returns it as an Actor. */
export async function makeUser(
  role: "admin" | "member" = "member",
  perms: Partial<Permissions> = {},
  username = `user${++counter}`,
): Promise<Actor & { username: string }> {
  const id = `id_${username}_${++counter}`;
  const permissions = { ...DEFAULT_MEMBER_PERMISSIONS, ...perms };
  await db.insert(user).values({
    id,
    name: username,
    email: `${username}@print-backlog.local`,
    username,
    role,
  });
  await db.insert(userPermissions).values({ userId: id, ...permissions });
  return { id, role, permissions, username };
}

/** Seeds the default columns and returns them in board order. */
export async function makeBoard() {
  await seedBase(db);
  return db.select().from(boardColumns).orderBy(asc(boardColumns.position));
}

export function validInput(over: Partial<PrintInput> = {}): PrintInput {
  return {
    title: "Bracket",
    material: "pla",
    colorAnyOk: false,
    quantity: 1,
    priority: "normal",
    labelIds: [],
    tableColumns: [],
    tableRows: [],
    ...over,
  };
}
