import { and, asc, eq, exists, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { boardColumns, printLabels, printTableRows, prints, user } from "@/db/schema";
import { type PrintInput } from "@/lib/schemas/print";
import { type Actor, ForbiddenError, ValidationError, can, visiblePrintsWhere } from "@/server/authz";
import { type PrintSnapshot, diffPrint } from "@/server/history";
import { recordEvent, transact } from "./events";
import {
  UUID_RE,
  assertLabelsExist,
  loadDetail,
  loadVisible,
  parseInput,
  positionBefore,
  retryOnPositionConflict,
  snapshotOf,
} from "./print-internals";
import type { BoardCard, BoardColumn, BoardFilters, PrintDetail } from "./types";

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
    filters.archivedOnly ? isNotNull(prints.archivedAt) : filters.includeArchived ? undefined : isNull(prints.archivedAt),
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
      thumbnailId: sql<string | null>`(select a.id from attachments a where a.print_id = ${prints.id} and a.kind = 'image' order by a.created_at, a.id limit 1)`,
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
      thumbnailId: r.thumbnailId,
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
    transact(async (tx) => {
      // Admins may file a print on someone else's behalf. Members always own what they create.
      let requesterId = actor.id;
      if (admin && input.requesterId && input.requesterId !== actor.id) {
        const [owner] = await tx.select({ id: user.id, banned: user.banned }).from(user).where(eq(user.id, input.requesterId));
        if (!owner || owner.banned) throw new ValidationError("Pick an active user as the owner");
        requesterId = owner.id;
      }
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
          requesterId,
          printerId: admin ? input.printerId : null,
          estMinutes: admin ? input.estMinutes : null,
          estGrams: admin ? input.estGrams : null,
        })
        .returning({ id: prints.id });

      if (input.labelIds.length) {
        await tx.insert(printLabels).values([...new Set(input.labelIds)].map((labelId) => ({ printId: row.id, labelId })));
      }
      if (input.tableRows.length) {
        await tx.insert(printTableRows).values(
          input.tableRows.map((r, i) => ({
            printId: row.id,
            position: i,
            values: r.values,
            qty: r.qty,
            printedCount: admin ? r.printedCount : 0,
          })),
        );
      }
      await recordEvent(tx, { printId: row.id, actorId: actor.id, type: "created", meta: { title: input.title } });
      return loadDetail(tx, row.id);
    }),
  );
}

export async function updatePrint(actor: Actor, id: string, raw: PrintInput): Promise<PrintDetail> {
  const input = parseInput(raw);
  const admin = actor.role === "admin";

  return transact(async (tx) => {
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
    // Rows keep their id across edits. Only admins may change printedCount.
    const existing = new Map(beforeDetail.tableRows.map((r) => [r.id, r]));
    const nextRows = input.tableRows.map((r) => {
      const prev = r.id ? existing.get(r.id) : undefined;
      if (r.id && !prev) throw new ValidationError("Unknown table row");
      const printedCount = admin ? r.printedCount : (prev?.printedCount ?? 0);
      if (printedCount > r.qty) throw new ValidationError("Quantity cannot be below the printed count");
      return { id: prev?.id ?? crypto.randomUUID(), values: r.values, qty: r.qty, printedCount };
    });

    const after: PrintSnapshot = {
      ...next,
      labels: [...new Set(input.labelIds)].sort(),
      tableRows: nextRows,
    };

    const diff = diffPrint(before, after);
    const orderChanged = nextRows.map((r) => r.id).join() !== before.tableRows.map((r) => r.id).join();
    if (diff.length === 0 && !orderChanged) return beforeDetail;

    await assertLabelsExist(tx, input.labelIds);
    if (diff.length > 0) {
      await tx.update(prints).set({ ...next, updatedAt: new Date() }).where(eq(prints.id, id));
      await tx.delete(printLabels).where(eq(printLabels.printId, id));
      if (after.labels.length) {
        await tx.insert(printLabels).values(after.labels.map((labelId) => ({ printId: id, labelId })));
      }
    }
    await tx.delete(printTableRows).where(eq(printTableRows.printId, id));
    if (nextRows.length) {
      await tx.insert(printTableRows).values(nextRows.map((r, i) => ({ ...r, printId: id, position: i })));
    }
    if (diff.length === 0) return loadDetail(tx, id);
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
    transact(async (tx) => {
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
  await transact(async (tx) => {
    const current = await loadVisible(tx, actor, id);
    if (!can(actor, "delete", current)) throw new ForbiddenError();
    await tx.update(prints).set({ deletedAt: new Date() }).where(eq(prints.id, id));
    await recordEvent(tx, { printId: id, actorId: actor.id, type: "deleted", meta: { title: current.title } });
  });
}

