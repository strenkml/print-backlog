import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { ZodError } from "zod";
import { type Db, type Tx } from "@/db";
import { boardColumns, labels, printLabels, printTableRows, prints, user } from "@/db/schema";
import { type PrintInput, normalizePrintInput, printInputSchema } from "@/lib/schemas/print";
import { type Actor, NotFoundError, ValidationError, visiblePrintsWhere } from "@/server/authz";
import type { PrintSnapshot } from "@/server/history";
import { UUID_RE } from "@/lib/uuid";
import type { PrintDetail } from "./types";

export type Conn = Db | Tx;
export type PrintRow = typeof prints.$inferSelect;

export { UUID_RE };


export function parseInput(raw: PrintInput) {
  try {
    return normalizePrintInput(printInputSchema.parse(raw));
  } catch (e) {
    if (e instanceof ZodError) throw new ValidationError(e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    throw e;
  }
}

function pgError(e: unknown): { code?: string; constraint_name?: string } {
  const err = e as { cause?: { code?: string; constraint_name?: string }; code?: string; constraint_name?: string };
  return err.cause ?? err;
}

/** Re-runs a whole transaction when two writers picked the same (column, position). */
export async function retryOnPositionConflict<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const { code, constraint_name } = pgError(e);
      if (attempt < 8 && code === "23505" && constraint_name === "prints_column_position_uniq") continue;
      throw e;
    }
  }
}

export async function loadVisible(conn: Conn, actor: Actor, id: string): Promise<PrintRow> {
  if (!UUID_RE.test(id)) throw new NotFoundError();
  const [row] = await conn
    .select()
    .from(prints)
    .where(and(eq(prints.id, id), isNull(prints.deletedAt), visiblePrintsWhere(actor)));
  if (!row) throw new NotFoundError();
  return row;
}

/** Drafts are not on the board yet: moving, commenting, archiving and the like wait until they are published. */
export function assertPublished(row: { isDraft: boolean }) {
  if (row.isDraft) throw new ValidationError("This print is a draft. Publish it first.");
}

export async function loadDetail(conn: Conn, id: string): Promise<PrintDetail> {
  const [row] = await conn
    .select({ p: prints, requesterName: user.name })
    .from(prints)
    .innerJoin(user, eq(user.id, prints.requesterId))
    .where(eq(prints.id, id));
  if (!row) throw new NotFoundError();
  const labelRows = await conn.select({ labelId: printLabels.labelId }).from(printLabels).where(eq(printLabels.printId, id));
  const rows = await conn
    .select()
    .from(printTableRows)
    .where(eq(printTableRows.printId, id))
    .orderBy(asc(printTableRows.position));
  const { p } = row;
  return {
    id: p.id,
    isDraft: p.isDraft,
    title: p.title,
    description: p.description,
    sourceUrl: p.sourceUrl,
    onshapeLocation: p.onshapeLocation,
    material: p.material,
    materialOther: p.materialOther,
    color: p.color,
    colorAnyOk: p.colorAnyOk,
    quantity: p.quantity,
    priority: p.priority,
    needBy: p.needBy,
    columnId: p.columnId,
    position: p.position,
    requesterId: p.requesterId,
    requesterName: row.requesterName,
    printerId: p.printerId,
    estMinutes: p.estMinutes,
    estGrams: p.estGrams,
    needsInfo: p.needsInfo,
    needsInfoNote: p.needsInfoNote,
    tableColumns: p.tableColumns,
    tableRows: rows.map((r) => ({ id: r.id, values: r.values, qty: r.qty, printedCount: r.printedCount })),
    labelIds: labelRows.map((l) => l.labelId).sort(),
    duplicatedFromId: p.duplicatedFromId,
    completedAt: p.completedAt,
    archivedAt: p.archivedAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function snapshotOf(d: PrintDetail): PrintSnapshot {
  return {
    title: d.title,
    description: d.description,
    sourceUrl: d.sourceUrl,
    onshapeLocation: d.onshapeLocation,
    material: d.material,
    materialOther: d.materialOther,
    color: d.color,
    colorAnyOk: d.colorAnyOk,
    quantity: d.quantity,
    priority: d.priority,
    needBy: d.needBy,
    printerId: d.printerId,
    estMinutes: d.estMinutes,
    estGrams: d.estGrams,
    tableColumns: d.tableColumns,
    labels: d.labelIds,
    tableRows: d.tableRows,
  };
}

export async function assertLabelsExist(conn: Conn, ids: string[]) {
  if (ids.length === 0) return;
  const found = await conn.select({ id: labels.id }).from(labels).where(inArray(labels.id, ids));
  if (found.length !== new Set(ids).size) throw new ValidationError("Unknown label");
}

/** Where new and reprinted prints land: the column marked "starts here", else the first column. */
export async function startColumn(conn: Conn) {
  const [col] = await conn
    .select()
    .from(boardColumns)
    .orderBy(desc(boardColumns.startsHere), asc(boardColumns.position))
    .limit(1);
  if (!col) throw new ValidationError("The board has no columns");
  return col;
}

/** Position key for a card landing before `beforeId` (or at the end) in `columnId`, ignoring `excludeId`. */
export async function positionBefore(conn: Conn, columnId: string, excludeId: string | null, beforeId: string | null) {
  const siblings = await conn
    .select({ id: prints.id, position: prints.position })
    .from(prints)
    .where(and(eq(prints.columnId, columnId), excludeId ? ne(prints.id, excludeId) : undefined))
    .orderBy(asc(prints.position));
  if (beforeId === null) return generateKeyBetween(siblings.at(-1)?.position ?? null, null);
  const idx = siblings.findIndex((s) => s.id === beforeId);
  if (idx < 0) throw new ValidationError("beforeId is not in the target column");
  return generateKeyBetween(siblings[idx - 1]?.position ?? null, siblings[idx].position);
}
