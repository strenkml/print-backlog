import { and, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { appSettings, attachments, boardColumns, printLabels, printTableRows, prints } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError, type Actor, can } from "@/server/authz";
import { recordEvent, transact } from "./events";
import { assertPublished, loadDetail, loadVisible, positionBefore, retryOnPositionConflict, startColumn } from "./print-internals";
import type { PrintDetail } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Admin marks how many pieces of one table row are printed. */
export async function setPrintedCount(
  actor: Actor,
  printId: string,
  rowId: string,
  printedCount: number,
): Promise<PrintDetail> {
  return transact(async (tx) => {
    assertPublished(await loadVisible(tx, actor, printId));
    if (!can(actor, "admin")) throw new ForbiddenError();
    const [row] = await tx
      .select()
      .from(printTableRows)
      .where(and(eq(printTableRows.id, rowId), eq(printTableRows.printId, printId)));
    if (!row) throw new NotFoundError();
    if (!Number.isInteger(printedCount) || printedCount < 0 || printedCount > row.qty) {
      throw new ValidationError(`Printed count must be a whole number from 0 to ${row.qty}`);
    }
    if (printedCount === row.printedCount) return loadDetail(tx, printId);

    await tx.update(printTableRows).set({ printedCount }).where(eq(printTableRows.id, rowId));
    const snap = (n: number) => ({ id: row.id, values: row.values, qty: row.qty, printedCount: n });
    await recordEvent(tx, {
      printId,
      actorId: actor.id,
      type: "updated",
      diff: [{ field: `table.row:${rowId}`, from: snap(row.printedCount), to: snap(printedCount) }],
    });
    await tx.update(prints).set({ updatedAt: new Date() }).where(eq(prints.id, printId));
    return loadDetail(tx, printId);
  });
}

/** Admin marks every row of the table fully printed, as one history entry. */
export async function setAllPrinted(actor: Actor, printId: string): Promise<PrintDetail> {
  return transact(async (tx) => {
    assertPublished(await loadVisible(tx, actor, printId));
    if (!can(actor, "admin")) throw new ForbiddenError();
    const rows = await tx.select().from(printTableRows).where(eq(printTableRows.printId, printId));
    const open = rows.filter((r) => r.printedCount < r.qty);
    if (open.length === 0) return loadDetail(tx, printId);

    const snap = (r: (typeof rows)[number], n: number) => ({ id: r.id, values: r.values, qty: r.qty, printedCount: n });
    for (const r of open) await tx.update(printTableRows).set({ printedCount: r.qty }).where(eq(printTableRows.id, r.id));
    await recordEvent(tx, {
      printId,
      actorId: actor.id,
      type: "updated",
      diff: open.map((r) => ({ field: `table.row:${r.id}`, from: snap(r, r.printedCount), to: snap(r, r.qty) })),
    });
    await tx.update(prints).set({ updatedAt: new Date() }).where(eq(prints.id, printId));
    return loadDetail(tx, printId);
  });
}

/** Reprint: new card in the start column with the same request. Requester stays the original requester. */
export async function duplicatePrint(actor: Actor, id: string): Promise<PrintDetail> {
  return retryOnPositionConflict(() =>
    transact(async (tx) => {
      const current = await loadVisible(tx, actor, id);
      assertPublished(current);
      if (!can(actor, "create")) throw new ForbiddenError();
      const src = await loadDetail(tx, current.id);
      const first = await startColumn(tx);
      const position = await positionBefore(tx, first.id, null, null);

      const [copy] = await tx
        .insert(prints)
        .values({
          title: src.title,
          description: src.description,
          sourceUrl: src.sourceUrl,
          onshapeLocation: src.onshapeLocation,
          material: src.material,
          materialOther: src.materialOther,
          color: src.color,
          colorAnyOk: src.colorAnyOk,
          quantity: src.quantity,
          priority: src.priority,
          needBy: src.needBy,
          tableColumns: src.tableColumns,
          columnId: first.id,
          position,
          requesterId: src.requesterId,
          printerId: src.printerId,
          estMinutes: src.estMinutes,
          estGrams: src.estGrams,
          duplicatedFromId: src.id,
        })
        .returning({ id: prints.id });

      if (src.labelIds.length) {
        await tx.insert(printLabels).values(src.labelIds.map((labelId) => ({ printId: copy.id, labelId })));
      }
      if (src.tableRows.length) {
        await tx.insert(printTableRows).values(
          src.tableRows.map((r, i) => ({ printId: copy.id, position: i, values: r.values, qty: r.qty, printedCount: 0 })),
        );
      }
      const files = await tx.select().from(attachments).where(eq(attachments.printId, src.id));
      if (files.length) {
        await tx.insert(attachments).values(
          files.map((f) => ({
            printId: copy.id,
            uploaderId: f.uploaderId,
            filename: f.filename,
            mime: f.mime,
            size: f.size,
            storagePath: f.storagePath,
            kind: f.kind,
          })),
        );
      }

      await recordEvent(tx, { printId: copy.id, actorId: actor.id, type: "created", meta: { title: src.title, duplicatedFrom: src.id } });
      await recordEvent(tx, { printId: copy.id, actorId: actor.id, type: "duplicated", meta: { fromPrintId: src.id } });
      await recordEvent(tx, { printId: src.id, actorId: actor.id, type: "duplicated", meta: { toPrintId: copy.id } });
      return loadDetail(tx, copy.id);
    }),
  );
}

export async function setArchived(actor: Actor, id: string, archived: boolean): Promise<void> {
  await transact(async (tx) => {
    const current = await loadVisible(tx, actor, id);
    assertPublished(current);
    if (!can(actor, "admin")) throw new ForbiddenError();
    if (Boolean(current.archivedAt) === archived) return;
    // Restoring restarts the archive timer; otherwise the next sweep would archive the card again at once.
    const restart = !archived && current.completedAt ? { completedAt: new Date() } : {};
    await tx
      .update(prints)
      .set({ archivedAt: archived ? new Date() : null, ...restart })
      .where(eq(prints.id, id));
    await recordEvent(tx, { printId: id, actorId: actor.id, type: archived ? "archived" : "restored" });
  });
}

/** Archives done cards older than app_settings.archiveAfterDays. Returns how many were archived. */
export async function sweepArchive(now: Date = new Date()): Promise<number> {
  return transact(async (tx) => {
    const [settings] = await tx.select().from(appSettings);
    const days = settings?.archiveAfterDays ?? 14;
    const cutoff = new Date(now.getTime() - days * DAY_MS);
    const doneColumns = tx.select({ id: boardColumns.id }).from(boardColumns).where(eq(boardColumns.isDone, true));

    const archived = await tx
      .update(prints)
      .set({ archivedAt: now })
      .where(
        and(
          isNull(prints.archivedAt),
          isNull(prints.deletedAt),
          isNotNull(prints.completedAt),
          lte(prints.completedAt, cutoff),
          inArray(prints.columnId, doneColumns),
        ),
      )
      .returning({ id: prints.id });

    for (const { id } of archived) {
      await recordEvent(tx, { printId: id, actorId: null, type: "archived", meta: { auto: true } });
    }
    return archived.length;
  });
}

/** Admin asks the requester for information (note) or clears the flag (note = null). */
export async function setNeedsInfo(actor: Actor, id: string, note: string | null): Promise<void> {
  await transact(async (tx) => {
    assertPublished(await loadVisible(tx, actor, id));
    if (!can(actor, "admin")) throw new ForbiddenError();
    if (note === null) {
      await tx.update(prints).set({ needsInfo: false, needsInfoNote: null }).where(eq(prints.id, id));
      await recordEvent(tx, { printId: id, actorId: actor.id, type: "needs_info_cleared" });
      return;
    }
    const text = note.trim();
    if (!text) throw new ValidationError("Say what information is needed");
    if (text.length > 500) throw new ValidationError("Note is too long (500 characters max)");
    await tx.update(prints).set({ needsInfo: true, needsInfoNote: text }).where(eq(prints.id, id));
    await recordEvent(tx, { printId: id, actorId: actor.id, type: "needs_info_set", meta: { note: text } });
  });
}
