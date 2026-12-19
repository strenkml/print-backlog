import { and, asc, count, desc, eq, exists, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { boardColumns, printLabels, printTableRows, prints, user } from "@/db/schema";
import { type PrintInput } from "@/lib/schemas/print";
import { type Actor, ForbiddenError, ValidationError, can, visiblePrintsWhere } from "@/server/authz";
import { type PrintSnapshot, diffPrint } from "@/server/history";
import { recordEvent, transact } from "./events";
import {
  UUID_RE,
  type PrintRow,
  assertLabelsExist,
  assertPublished,
  loadDetail,
  loadVisible,
  parseInput,
  positionBefore,
  retryOnPositionConflict,
  snapshotOf,
  startColumn,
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
    eq(prints.isDraft, false),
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

export type DraftItem = {
  id: string;
  title: string;
  requesterId: string;
  requesterName: string;
  updatedAt: Date;
};

const draftsWhere = (actor: Actor) =>
  and(eq(prints.isDraft, true), isNull(prints.deletedAt), visiblePrintsWhere(actor));

/** Drafts the actor can see (their own; an admin sees everyone's), newest first. */
export async function listDrafts(actor: Actor): Promise<DraftItem[]> {
  return db
    .select({ id: prints.id, title: prints.title, requesterId: prints.requesterId, requesterName: user.name, updatedAt: prints.updatedAt })
    .from(prints)
    .innerJoin(user, eq(user.id, prints.requesterId))
    .where(draftsWhere(actor))
    .orderBy(desc(prints.updatedAt));
}

export async function countDrafts(actor: Actor): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(prints).where(draftsWhere(actor));
  return n;
}

/**
 * Files a draft: it lands at the end of its column, counts as created now, and admins hear about it
 * like any new print. Runs inside the caller's transaction.
 */
async function publishInTx(tx: Tx, actor: Actor, row: PrintRow): Promise<void> {
  const [col] = await tx.select().from(boardColumns).where(eq(boardColumns.id, row.columnId));
  const now = new Date();
  const position = await positionBefore(tx, row.columnId, row.id, null);
  await tx
    .update(prints)
    .set({ isDraft: false, position, createdAt: now, updatedAt: now, completedAt: col?.isDone ? now : null })
    .where(eq(prints.id, row.id));
  await recordEvent(tx, { printId: row.id, actorId: actor.id, type: "created", meta: { title: row.title } });
}

export async function publishPrint(actor: Actor, id: string): Promise<PrintDetail> {
  return retryOnPositionConflict(() =>
    transact(async (tx) => {
      const current = await loadVisible(tx, actor, id);
      if (!can(actor, "edit", current)) throw new ForbiddenError();
      if (!current.isDraft) return loadDetail(tx, id);
      await publishInTx(tx, actor, current);
      return loadDetail(tx, id);
    }),
  );
}

/** `draft: true` saves the print without filing it: no board card, no notifications. */
export async function createPrint(actor: Actor, raw: PrintInput, opts: { draft?: boolean } = {}): Promise<PrintDetail> {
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
      // Admins may pick the starting column; everyone else gets the "starts here" column.
      let first = await startColumn(tx);
      if (admin && input.columnId) {
        const [chosen] = await tx.select().from(boardColumns).where(eq(boardColumns.id, input.columnId));
        if (!chosen) throw new ValidationError("Unknown column");
        first = chosen;
      }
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
          isDraft: !!opts.draft,
          completedAt: first.isDone && !opts.draft ? new Date() : null,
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
      if (!opts.draft) await recordEvent(tx, { printId: row.id, actorId: actor.id, type: "created", meta: { title: input.title } });
      return loadDetail(tx, row.id);
    }),
  );
}

/** Editing a draft is silent (no history, no notifications). `publish: true` then files it. */
export async function updatePrint(actor: Actor, id: string, raw: PrintInput, opts: { publish?: boolean } = {}): Promise<PrintDetail> {
  const input = parseInput(raw);
  const admin = actor.role === "admin";

  return transact(async (tx) => {
    const loaded = await loadVisible(tx, actor, id);
    if (!can(actor, "edit", loaded)) throw new ForbiddenError();
    // An admin can change the owner of any print, and a draft's column too. A filed print moves through the board instead.
    const placement: { requesterId?: string; columnId?: string; position?: string } = {};
    if (admin) {
      if (input.requesterId && input.requesterId !== loaded.requesterId) {
        const [owner] = await tx.select({ id: user.id, name: user.name, banned: user.banned }).from(user).where(eq(user.id, input.requesterId));
        if (!owner || owner.banned) throw new ValidationError("Pick an active user as the owner");
        placement.requesterId = owner.id;
        if (!loaded.isDraft) {
          const [prev] = await tx.select({ name: user.name }).from(user).where(eq(user.id, loaded.requesterId));
          await recordEvent(tx, { printId: id, actorId: actor.id, type: "updated", diff: [{ field: "owner", from: prev?.name ?? null, to: owner.name }] });
        }
      }
    }
    if (loaded.isDraft && admin) {
      if (input.columnId && input.columnId !== loaded.columnId) {
        const [col] = await tx.select({ id: boardColumns.id }).from(boardColumns).where(eq(boardColumns.id, input.columnId));
        if (!col) throw new ValidationError("Unknown column");
        placement.columnId = col.id;
        placement.position = await positionBefore(tx, col.id, id, null);
      }
    }
    if (Object.keys(placement).length > 0) await tx.update(prints).set(placement).where(eq(prints.id, id));
    const current = { ...loaded, ...placement };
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
    const publishing = current.isDraft && !!opts.publish;
    if (diff.length === 0 && !orderChanged) {
      if (!publishing) return beforeDetail;
      await publishInTx(tx, actor, current);
      return loadDetail(tx, id);
    }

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
    if (current.isDraft) {
      if (publishing) await publishInTx(tx, actor, { ...current, ...next });
      return loadDetail(tx, id);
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
      assertPublished(current);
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
    // A draft was never announced, so deleting it is not either.
    if (!current.isDraft) await recordEvent(tx, { printId: id, actorId: actor.id, type: "deleted", meta: { title: current.title } });
  });
}

