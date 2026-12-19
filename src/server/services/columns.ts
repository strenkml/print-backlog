import { asc, count, eq, inArray, max } from "drizzle-orm";
import { db } from "@/db";
import { boardColumns, prints } from "@/db/schema";
import { UUID_RE } from "@/lib/uuid";
import { type Actor, ForbiddenError, NotFoundError, ValidationError, can } from "@/server/authz";

type Column = typeof boardColumns.$inferSelect;

function requireAdmin(actor: Actor) {
  if (!can(actor, "admin")) throw new ForbiddenError();
}

function cleanName(raw: string): string {
  const name = raw.trim();
  if (!name) throw new ValidationError("Column name is required");
  if (name.length > 60) throw new ValidationError("Column name must be at most 60 characters");
  return name;
}

async function requireColumn(id: string): Promise<Column> {
  if (!UUID_RE.test(id)) throw new NotFoundError();
  const [col] = await db.select().from(boardColumns).where(eq(boardColumns.id, id));
  if (!col) throw new NotFoundError();
  return col;
}

export async function createColumn(actor: Actor, input: { name: string }): Promise<Column> {
  requireAdmin(actor);
  const name = cleanName(input.name);
  const [{ top }] = await db.select({ top: max(boardColumns.position) }).from(boardColumns);
  const [col] = await db
    .insert(boardColumns)
    .values({ name, position: (top ?? -1) + 1 })
    .returning();
  return col;
}

export async function renameColumn(actor: Actor, id: string, name: string): Promise<void> {
  requireAdmin(actor);
  const clean = cleanName(name);
  await requireColumn(id);
  await db.update(boardColumns).set({ name: clean }).where(eq(boardColumns.id, id));
}

/** `ids` must be every column exactly once, in the new order. */
export async function reorderColumns(actor: Actor, ids: string[]): Promise<void> {
  requireAdmin(actor);
  const existing = await db.select({ id: boardColumns.id }).from(boardColumns);
  const known = new Set(existing.map((c) => c.id));
  if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
    throw new ValidationError("The new order must list every column exactly once");
  }
  await db.transaction(async (tx) => {
    for (const [i, id] of ids.entries()) {
      await tx.update(boardColumns).set({ position: i }).where(eq(boardColumns.id, id));
    }
  });
}

export async function updateColumnFlags(
  actor: Actor,
  id: string,
  flags: { isDone?: boolean; notifyRequester?: boolean; startsHere?: boolean },
): Promise<void> {
  requireAdmin(actor);
  await requireColumn(id);
  const set: Partial<Pick<Column, "isDone" | "notifyRequester" | "startsHere">> = {};
  if (flags.isDone !== undefined) set.isDone = flags.isDone;
  if (flags.notifyRequester !== undefined) set.notifyRequester = flags.notifyRequester;
  if (flags.startsHere !== undefined) set.startsHere = flags.startsHere;
  if (Object.keys(set).length === 0) return;
  await db.transaction(async (tx) => {
    // Only one column is where new prints start.
    if (set.startsHere) await tx.update(boardColumns).set({ startsHere: false });
    await tx.update(boardColumns).set(set).where(eq(boardColumns.id, id));
  });
}

/** Blocked while any print (archived or soft-deleted included) still points at the column, and for the last column. */
export async function deleteColumn(actor: Actor, id: string): Promise<void> {
  requireAdmin(actor);
  await requireColumn(id);
  const [{ total }] = await db.select({ total: count() }).from(boardColumns);
  if (total <= 1) throw new ValidationError("The board needs at least one column");
  const [{ n }] = await db.select({ n: count() }).from(prints).where(eq(prints.columnId, id));
  if (n > 0) throw new ValidationError("Move or delete this column's prints first");
  try {
    await db.delete(boardColumns).where(eq(boardColumns.id, id));
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23503") {
      throw new ValidationError("Move or delete this column's prints first");
    }
    throw e;
  }
  const rest = await db.select({ id: boardColumns.id }).from(boardColumns).orderBy(asc(boardColumns.position));
  await db.transaction(async (tx) => {
    for (const [i, c] of rest.entries()) await tx.update(boardColumns).set({ position: i }).where(inArray(boardColumns.id, [c.id]));
  });
}
