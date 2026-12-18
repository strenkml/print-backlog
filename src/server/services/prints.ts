import { and, asc, eq, exists, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import { ZodError } from "zod";
import { type Db, type Tx, db } from "@/db";
import { boardColumns, labels, printLabels, printTableRows, prints, user } from "@/db/schema";
import { type PrintInput, normalizePrintInput, printInputSchema } from "@/lib/schemas/print";
import {
  type Actor,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  can,
  visiblePrintsWhere,
} from "@/server/authz";
import { type PrintSnapshot, diffPrint } from "@/server/history";
import { recordEvent } from "./events";
import type { BoardCard, BoardColumn, BoardFilters, PrintDetail } from "./types";

type Conn = Db | Tx;
type PrintRow = typeof prints.$inferSelect;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- helpers ----------

function parseInput(raw: PrintInput) {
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
async function retryOnPositionConflict<T>(fn: () => Promise<T>): Promise<T> {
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

async function loadVisible(conn: Conn, actor: Actor, id: string): Promise<PrintRow> {
  if (!UUID_RE.test(id)) throw new NotFoundError();
  const [row] = await conn
    .select()
    .from(prints)
    .where(and(eq(prints.id, id), isNull(prints.deletedAt), visiblePrintsWhere(actor)));
  if (!row) throw new NotFoundError();
  return row;
}

async function loadDetail(conn: Conn, id: string): Promise<PrintDetail> {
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

function snapshotOf(d: PrintDetail): PrintSnapshot {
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

async function assertLabelsExist(conn: Conn, ids: string[]) {
  if (ids.length === 0) return;
  const found = await conn.select({ id: labels.id }).from(labels).where(inArray(labels.id, ids));
  if (found.length !== new Set(ids).size) throw new ValidationError("Unknown label");
}

/** Position key for a card landing before `beforeId` (or at the end) in `columnId`, ignoring `excludeId`. */
async function positionBefore(conn: Conn, columnId: string, excludeId: string | null, beforeId: string | null) {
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

// ---------- reads ----------

export async function getPrint(actor: Actor, id: string): Promise<PrintDetail> {
  const row = await loadVisible(db, actor, id);
  return loadDetail(db, row.id);
}

export async function listBoard(actor: Actor, filters: BoardFilters): Promise<{ columns: BoardColumn[] }> {
  const cols = await db.select().from(boardColumns).orderBy(asc(boardColumns.position));

  const q = filters.q?.trim();
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const where = and(
    isNull(prints.deletedAt),
    visiblePrintsWhere(actor),
    filters.includeArchived ? undefined : isNull(prints.archivedAt),
    like ? or(ilike(prints.title, like), ilike(prints.description, like)) : undefined,
    filters.requesterId ? eq(prints.requesterId, filters.requesterId) : undefined,
    filters.material ? eq(prints.material, filters.material) : undefined,
    filters.printerId ? eq(prints.printerId, filters.printerId) : undefined,
    filters.priority ? eq(prints.priority, filters.priority) : undefined,
    filters.needsInfo === undefined ? undefined : eq(prints.needsInfo, filters.needsInfo),
    filters.labelId
      ? exists(
          db
            .select({ one: sql`1` })
            .from(printLabels)
            .where(and(eq(printLabels.printId, prints.id), eq(printLabels.labelId, filters.labelId))),
        )
      : undefined,
  );

  const rows = await db
    .select({
      p: prints,
      requesterName: user.name,
      rowQty: sql<number>`coalesce((select sum(r.qty) from print_table_rows r where r.print_id = ${prints.id}), 0)::int`,
      rowPrinted: sql<number>`coalesce((select sum(r.printed_count) from print_table_rows r where r.print_id = ${prints.id}), 0)::int`,
    })
    .from(prints)
    .innerJoin(user, eq(user.id, prints.requesterId))
    .where(where)
    .orderBy(asc(prints.position));

  const ids = rows.map((r) => r.p.id);
  const labelRows = ids.length
    ? await db.select().from(printLabels).where(inArray(printLabels.printId, ids))
    : [];
  const labelsByPrint = new Map<string, string[]>();
  for (const l of labelRows) labelsByPrint.set(l.printId, [...(labelsByPrint.get(l.printId) ?? []), l.labelId]);

  const byColumn = new Map<string, BoardCard[]>();
  for (const r of rows) {
    const { p } = r;
    const card: BoardCard = {
      id: p.id,
      title: p.title,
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
      requesterName: r.requesterName,
      printerId: p.printerId,
      estMinutes: p.estMinutes,
      estGrams: p.estGrams,
      needsInfo: p.needsInfo,
      labelIds: (labelsByPrint.get(p.id) ?? []).sort(),
      rowQty: r.rowQty,
      rowPrinted: r.rowPrinted,
      archivedAt: p.archivedAt,
    };
    byColumn.set(p.columnId, [...(byColumn.get(p.columnId) ?? []), card]);
  }

  return { columns: cols.map((c) => ({ ...c, cards: byColumn.get(c.id) ?? [] })) };
}

// ---------- writes ----------

export async function createPrint(actor: Actor, raw: PrintInput): Promise<PrintDetail> {
  if (!can(actor, "create")) throw new ForbiddenError();
  const input = parseInput(raw);
  const admin = actor.role === "admin";

  return retryOnPositionConflict(() =>
    db.transaction(async (tx) => {
      const [first] = await tx.select().from(boardColumns).orderBy(asc(boardColumns.position)).limit(1);
      if (!first) throw new ValidationError("The board has no columns");
      await assertLabelsExist(tx, input.labelIds);
      const position = await positionBefore(tx, first.id, null, null);

      const [row] = await tx
        .insert(prints)
        .values({
          title: input.title,
          description: input.description,
          sourceUrl: input.sourceUrl,
          onshapeLocation: input.onshapeLocation,
          material: input.material,
          materialOther: input.materialOther,
          color: input.color,
          colorAnyOk: input.colorAnyOk,
          quantity: input.quantity,
          priority: input.priority,
          needBy: input.needBy,
          tableColumns: input.tableColumns,
          columnId: first.id,
          position,
          requesterId: actor.id,
          printerId: admin ? input.printerId : null,
          estMinutes: admin ? input.estMinutes : null,
          estGrams: admin ? input.estGrams : null,
        })
        .returning({ id: prints.id });

      if (input.labelIds.length) {
        await tx.insert(printLabels).values([...new Set(input.labelIds)].map((labelId) => ({ printId: row.id, labelId })));
      }
      await recordEvent(tx, { printId: row.id, actorId: actor.id, type: "created", meta: { title: input.title } });
      return loadDetail(tx, row.id);
    }),
  );
}

export async function updatePrint(actor: Actor, id: string, raw: PrintInput): Promise<PrintDetail> {
  const input = parseInput(raw);
  const admin = actor.role === "admin";

  return db.transaction(async (tx) => {
    const current = await loadVisible(tx, actor, id);
    if (!can(actor, "edit", current)) throw new ForbiddenError();
    const beforeDetail = await loadDetail(tx, id);
    const before = snapshotOf(beforeDetail);

    const next = {
      title: input.title,
      description: input.description,
      sourceUrl: input.sourceUrl,
      onshapeLocation: input.onshapeLocation,
      material: input.material,
      materialOther: input.materialOther,
      color: input.color,
      colorAnyOk: input.colorAnyOk,
      quantity: input.quantity,
      priority: input.priority,
      needBy: input.needBy,
      tableColumns: input.tableColumns,
      printerId: admin ? input.printerId : beforeDetail.printerId,
      estMinutes: admin ? input.estMinutes : beforeDetail.estMinutes,
      estGrams: admin ? input.estGrams : beforeDetail.estGrams,
    };
    const after: PrintSnapshot = {
      ...next,
      labels: [...new Set(input.labelIds)].sort(),
      tableRows: before.tableRows,
    };

    const diff = diffPrint(before, after);
    if (diff.length === 0) return beforeDetail;

    await assertLabelsExist(tx, input.labelIds);
    await tx.update(prints).set({ ...next, updatedAt: new Date() }).where(eq(prints.id, id));
    await tx.delete(printLabels).where(eq(printLabels.printId, id));
    if (after.labels.length) {
      await tx.insert(printLabels).values(after.labels.map((labelId) => ({ printId: id, labelId })));
    }
    await recordEvent(tx, { printId: id, actorId: actor.id, type: "updated", diff });
    return loadDetail(tx, id);
  });
}

export async function movePrint(
  actor: Actor,
  id: string,
  to: { columnId: string; beforeId: string | null },
): Promise<PrintDetail> {
  return retryOnPositionConflict(() =>
    db.transaction(async (tx) => {
      const current = await loadVisible(tx, actor, id);
      if (!can(actor, "move", current)) throw new ForbiddenError();
      if (!UUID_RE.test(to.columnId)) throw new ValidationError("Unknown column");
      const [target] = await tx.select().from(boardColumns).where(eq(boardColumns.id, to.columnId));
      if (!target) throw new ValidationError("Unknown column");
      const [from] = await tx.select().from(boardColumns).where(eq(boardColumns.id, current.columnId));

      if (to.beforeId === id) throw new ValidationError("Cannot place a print before itself");
      const position = await positionBefore(tx, target.id, id, to.beforeId);

      const changedColumn = target.id !== current.columnId;
      const now = new Date();
      let completedAt = current.completedAt;
      if (target.isDone && !from.isDone) completedAt = now;
      else if (!target.isDone && from.isDone) completedAt = null;

      await tx
        .update(prints)
        .set({ columnId: target.id, position, completedAt, ...(changedColumn ? { updatedAt: now } : {}) })
        .where(eq(prints.id, id));

      if (changedColumn) {
        await recordEvent(tx, {
          printId: id,
          actorId: actor.id,
          type: "moved",
          diff: [{ field: "column", from: from.name, to: target.name }],
          meta: { fromColumnId: from.id, toColumnId: target.id },
        });
      }
      return loadDetail(tx, id);
    }),
  );
}

export async function deletePrint(actor: Actor, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const current = await loadVisible(tx, actor, id);
    if (!can(actor, "delete", current)) throw new ForbiddenError();
    await tx.update(prints).set({ deletedAt: new Date() }).where(eq(prints.id, id));
    await recordEvent(tx, { printId: id, actorId: actor.id, type: "deleted", meta: { title: current.title } });
  });
}

