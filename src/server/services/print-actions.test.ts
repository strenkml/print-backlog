import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, attachments, labels, printEvents, printLabels, printTableRows, prints } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/authz";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import {
  duplicatePrint,
  setArchived,
  setNeedsInfo,
  setAllPrinted,
  setPrintedCount,
  sweepArchive,
} from "./print-actions";
import { createPrint, getPrint, listBoard, movePrint, updatePrint } from "./prints";

type Board = Awaited<ReturnType<typeof makeBoard>>;
let backlog: Board[number], ready: Board[number], done: Board[number];

beforeEach(async () => {
  await resetDb();
  [backlog, ready, , done] = await makeBoard();
});

const events = (printId: string) => db.select().from(printEvents).where(eq(printEvents.printId, printId));
const cols = [
  { key: "length", label: "Length", unit: "mm" },
  { key: "width", label: "Width", unit: "mm" },
];
const tableInput = (over = {}) =>
  validInput({
    tableColumns: cols,
    tableRows: [
      { values: { length: 40, width: 20 }, qty: 3, printedCount: 0 },
      { values: { length: 60, width: 30 }, qty: 2, printedCount: 0 },
    ],
    ...over,
  });

describe("table rows in create/update", () => {
  it("persists rows in order and returns them with ids", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, tableInput());
    expect(p.tableRows.map((r) => [r.values.length, r.qty])).toEqual([
      [40, 3],
      [60, 2],
    ]);
    expect(p.tableRows[0].id).toBeTruthy();
  });

  it("shows row totals on the board even when quantity says otherwise", async () => {
    const dad = await makeUser("member");
    await createPrint(dad, tableInput({ quantity: 5 }));
    const card = (await listBoard(dad, {})).columns[0].cards[0];
    expect([card.rowQty, card.rowPrinted]).toEqual([5, 0]);
  });

  it("ignores printedCount from a member on create and update", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(
      dad,
      tableInput({ tableRows: [{ values: { length: 1 }, qty: 3, printedCount: 2 }] }),
    );
    expect(p.tableRows[0].printedCount).toBe(0);
    const [row] = p.tableRows;
    const after = await updatePrint(
      dad,
      p.id,
      tableInput({ tableRows: [{ id: row.id, values: { length: 1 }, qty: 3, printedCount: 3 }] }),
    );
    expect(after.tableRows[0].printedCount).toBe(0);
  });

  it("lets an admin set printedCount", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, tableInput({ tableRows: [{ values: {}, qty: 3, printedCount: 2 }] }));
    expect(p.tableRows[0].printedCount).toBe(2);
  });

  it("logs added, changed and removed rows with their ids", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, tableInput());
    const [r1, r2] = p.tableRows;
    const after = await updatePrint(
      dad,
      p.id,
      tableInput({
        tableRows: [
          { id: r1.id, values: { length: 40, width: 20 }, qty: 4, printedCount: 0 },
          { values: { length: 80, width: 10 }, qty: 1, printedCount: 0 },
        ],
      }),
    );
    const added = after.tableRows.find((r) => r.id !== r1.id)!;
    const ev = (await events(p.id)).find((e) => e.type === "updated")!;
    const fields = ev.diff.map((d) => d.field).sort();
    expect(fields).toEqual([`table.row:${added.id}`, `table.row:${r1.id}`, `table.row:${r2.id}`].sort());
    expect(ev.diff.find((d) => d.field === `table.row:${r2.id}`)).toMatchObject({ to: null });
    expect(ev.diff.find((d) => d.field === `table.row:${added.id}`)).toMatchObject({ from: null });
    expect(await db.select().from(printTableRows).where(eq(printTableRows.printId, p.id))).toHaveLength(2);
  });

  it("drops a removed column's values from every row and logs columns plus row diffs", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, tableInput());
    const after = await updatePrint(
      dad,
      p.id,
      tableInput({
        tableColumns: [cols[0]],
        tableRows: p.tableRows.map((r) => ({ id: r.id, values: r.values as Record<string, number>, qty: r.qty, printedCount: 0 })),
      }),
    );
    expect(after.tableRows.every((r) => !("width" in r.values))).toBe(true);
    const ev = (await events(p.id)).find((e) => e.type === "updated")!;
    const fields = ev.diff.map((d) => d.field);
    expect(fields).toContain("table.columns");
    expect(fields.filter((f) => f.startsWith("table.row:"))).toHaveLength(2);
  });

  it("rejects lowering qty below a row's printed count", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, tableInput({ tableRows: [{ values: {}, qty: 3, printedCount: 3 }] }));
    await expect(
      updatePrint(matt, p.id, tableInput({ tableRows: [{ id: p.tableRows[0].id, values: {}, qty: 2, printedCount: 3 }] })),
    ).rejects.toThrow();
    const dad = await makeUser("member");
    const own = await createPrint(dad, tableInput());
    await db.update(printTableRows).set({ printedCount: 2 }).where(eq(printTableRows.id, own.tableRows[0].id));
    await expect(
      updatePrint(dad, own.id, tableInput({ tableRows: [{ id: own.tableRows[0].id, values: {}, qty: 1, printedCount: 0 }] })),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects a row id that belongs to another print", async () => {
    const dad = await makeUser("member");
    const a = await createPrint(dad, tableInput());
    const b = await createPrint(dad, tableInput());
    await expect(
      updatePrint(dad, b.id, tableInput({ tableRows: [{ id: a.tableRows[0].id, values: {}, qty: 1, printedCount: 0 }] })),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("persists a pure row reorder without writing a history event", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, tableInput());
    const [r1, r2] = p.tableRows;
    const after = await updatePrint(
      dad,
      p.id,
      tableInput({
        tableRows: [r2, r1].map((r) => ({ id: r.id, values: r.values as Record<string, number>, qty: r.qty, printedCount: 0 })),
      }),
    );
    expect(after.tableRows.map((r) => r.id)).toEqual([r2.id, r1.id]);
    expect((await events(p.id)).filter((e) => e.type === "updated")).toHaveLength(0);
  });
});

describe("setAllPrinted", () => {
  it("finishes every open row with a single history entry", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, tableInput());
    await setPrintedCount(matt, p.id, p.tableRows[0].id, 1);
    const before = (await events(p.id)).length;
    const after = await setAllPrinted(matt, p.id);
    expect(after.tableRows.every((r) => r.printedCount === r.qty)).toBe(true);
    const all = await events(p.id);
    expect(all).toHaveLength(before + 1);
    expect(all.filter((e) => e.type === "updated" && e.diff.length === 2)).toHaveLength(1);
    await setAllPrinted(matt, p.id);
    expect(await events(p.id)).toHaveLength(before + 1);
  });

  it("is Forbidden for the requester", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, tableInput());
    await expect(setAllPrinted(dad, p.id)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("setPrintedCount", () => {
  it("lets an admin set it and records the row change", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, tableInput());
    const row = p.tableRows[0];
    const after = await setPrintedCount(matt, p.id, row.id, 2);
    expect(after.tableRows[0].printedCount).toBe(2);
    const ev = (await events(p.id)).find((e) => e.type === "updated")!;
    expect(ev.diff).toHaveLength(1);
    expect(ev.diff[0].field).toBe(`table.row:${row.id}`);
  });

  it("rejects values above qty and negative values", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, tableInput());
    const row = p.tableRows[0];
    await expect(setPrintedCount(matt, p.id, row.id, 4)).rejects.toBeInstanceOf(ValidationError);
    await expect(setPrintedCount(matt, p.id, row.id, -1)).rejects.toBeInstanceOf(ValidationError);
    await expect(setPrintedCount(matt, p.id, row.id, 1.5)).rejects.toBeInstanceOf(ValidationError);
  });

  it("is Forbidden for the requester and NotFound for a stranger", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const p = await createPrint(dad, tableInput());
    await expect(setPrintedCount(dad, p.id, p.tableRows[0].id, 1)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setPrintedCount(sis, p.id, p.tableRows[0].id, 1)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("is NotFound for a row that is not on this print", async () => {
    const matt = await makeUser("admin");
    const a = await createPrint(matt, tableInput());
    const b = await createPrint(matt, tableInput());
    await expect(setPrintedCount(matt, a.id, b.tableRows[0].id, 1)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("duplicatePrint", () => {
  it("copies fields, labels and table with printed counts reset, into the first column", async () => {
    const [label] = await db.insert(labels).values({ name: "gift" }).returning();
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    const orig = await createPrint(
      dad,
      tableInput({ title: "Shelf", color: "red", material: "petg", labelIds: [label.id] }),
    );
    await db.update(printTableRows).set({ printedCount: 1 }).where(eq(printTableRows.id, orig.tableRows[0].id));
    await movePrint(matt, orig.id, { columnId: done.id, beforeId: null });

    const copy = await duplicatePrint(matt, orig.id);
    expect(copy.id).not.toBe(orig.id);
    expect(copy).toMatchObject({
      title: "Shelf",
      color: "red",
      material: "petg",
      columnId: backlog.id,
      requesterId: dad.id,
      duplicatedFromId: orig.id,
      completedAt: null,
      archivedAt: null,
      needsInfo: false,
    });
    expect(copy.labelIds).toEqual([label.id]);
    expect(copy.tableRows.map((r) => [r.qty, r.printedCount])).toEqual([
      [3, 0],
      [2, 0],
    ]);
    expect(copy.tableRows[0].id).not.toBe(orig.tableRows[0].id);
    expect((await getPrint(matt, orig.id)).tableRows[0].printedCount).toBe(1);
    expect((await events(copy.id)).map((e) => e.type).sort()).toEqual(["created", "duplicated"]);
    expect((await events(orig.id)).some((e) => e.type === "duplicated")).toBe(true);
  });

  it("shares attachment files by copying the rows", async () => {
    const dad = await makeUser("member");
    const orig = await createPrint(dad, validInput());
    await db.insert(attachments).values({
      printId: orig.id,
      uploaderId: dad.id,
      filename: "a.stl",
      mime: "model/stl",
      size: 10,
      storagePath: "shared-file",
      kind: "model",
    });
    const copy = await duplicatePrint(dad, orig.id);
    const rows = await db.select().from(attachments).where(eq(attachments.printId, copy.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].storagePath).toBe("shared-file");
  });

  it("is NotFound for a stranger and Forbidden without canCreate", async () => {
    const dad = await makeUser("member", { canCreate: false });
    const sis = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await expect(duplicatePrint(sis, p.id)).rejects.toBeInstanceOf(NotFoundError);
    const own = await db
      .update(prints)
      .set({ requesterId: dad.id })
      .where(eq(prints.id, p.id))
      .returning();
    expect(own).toHaveLength(1);
    await expect(duplicatePrint(dad, p.id)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("archive", () => {
  it("setArchived is admin only and records archived / restored events", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    await expect(setArchived(dad, p.id, true)).rejects.toBeInstanceOf(ForbiddenError);
    await setArchived(matt, p.id, true);
    expect((await getPrint(matt, p.id)).archivedAt).toBeInstanceOf(Date);
    await setArchived(matt, p.id, false);
    expect((await getPrint(matt, p.id)).archivedAt).toBeNull();
    expect((await events(p.id)).map((e) => e.type)).toEqual(expect.arrayContaining(["archived", "restored"]));
  });

  it("sweepArchive archives only done cards older than archiveAfterDays, is idempotent, and logs a system event", async () => {
    await db.update(appSettings).set({ archiveAfterDays: 14 });
    const matt = await makeUser("admin");
    const old = await createPrint(matt, validInput({ title: "old" }));
    const fresh = await createPrint(matt, validInput({ title: "fresh" }));
    const notDone = await createPrint(matt, validInput({ title: "notdone" }));
    await movePrint(matt, old.id, { columnId: done.id, beforeId: null });
    await movePrint(matt, fresh.id, { columnId: done.id, beforeId: null });
    await movePrint(matt, notDone.id, { columnId: ready.id, beforeId: null });
    const now = new Date("2026-12-30T12:00:00Z");
    await db.update(prints).set({ completedAt: new Date("2026-12-10T12:00:00Z") }).where(eq(prints.id, old.id));
    await db.update(prints).set({ completedAt: new Date("2026-12-25T12:00:00Z") }).where(eq(prints.id, fresh.id));
    await db.update(prints).set({ completedAt: new Date("2026-01-01T00:00:00Z") }).where(eq(prints.id, notDone.id));

    expect(await sweepArchive(now)).toBe(1);
    expect(await sweepArchive(now)).toBe(0);
    expect((await getPrint(matt, old.id)).archivedAt).toEqual(now);
    expect((await getPrint(matt, fresh.id)).archivedAt).toBeNull();
    expect((await getPrint(matt, notDone.id)).archivedAt).toBeNull();
    const ev = (await events(old.id)).find((e) => e.type === "archived")!;
    expect(ev.actorId).toBeNull();
    expect(ev.meta).toMatchObject({ auto: true });
  });

  it("restoring a swept print restarts its archive timer so the next sweep leaves it alone", async () => {
    await db.update(appSettings).set({ archiveAfterDays: 14 });
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await movePrint(matt, p.id, { columnId: done.id, beforeId: null });
    await db.update(prints).set({ completedAt: new Date("2026-12-01T00:00:00Z") }).where(eq(prints.id, p.id));
    const now = new Date("2026-12-30T12:00:00Z");
    expect(await sweepArchive(now)).toBe(1);

    await setArchived(matt, p.id, false);
    const restored = await db.select().from(prints).where(eq(prints.id, p.id));
    expect(restored[0].archivedAt).toBeNull();
    expect(restored[0].completedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(await sweepArchive(new Date())).toBe(0);
    expect((await getPrint(matt, p.id)).archivedAt).toBeNull();
  });

  it("restoring a print that was never completed does not invent a completion time", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await setArchived(matt, p.id, true);
    await setArchived(matt, p.id, false);
    expect((await db.select().from(prints).where(eq(prints.id, p.id)))[0].completedAt).toBeNull();
  });

  it("sweepArchive skips soft-deleted cards", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await movePrint(matt, p.id, { columnId: done.id, beforeId: null });
    await db
      .update(prints)
      .set({ completedAt: new Date("2020-01-01"), deletedAt: new Date() })
      .where(eq(prints.id, p.id));
    expect(await sweepArchive(new Date("2026-12-30"))).toBe(0);
  });
});

describe("setNeedsInfo", () => {
  it("lets an admin flag and clear, with events", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    await setNeedsInfo(matt, p.id, "Which side is the hole on?");
    let cur = await getPrint(matt, p.id);
    expect(cur).toMatchObject({ needsInfo: true, needsInfoNote: "Which side is the hole on?" });
    await setNeedsInfo(matt, p.id, null);
    cur = await getPrint(matt, p.id);
    expect(cur).toMatchObject({ needsInfo: false, needsInfoNote: null });
    const types = (await events(p.id)).map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(["needs_info_set", "needs_info_cleared"]));
  });

  it("is Forbidden for the requester and rejects an empty note", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    await expect(setNeedsInfo(dad, p.id, "x")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setNeedsInfo(matt, p.id, "   ")).rejects.toBeInstanceOf(ValidationError);
  });

  it("keeps print_labels untouched by unrelated actions", async () => {
    const [label] = await db.insert(labels).values({ name: "x" }).returning();
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput({ labelIds: [label.id] }));
    await setNeedsInfo(matt, p.id, "note");
    expect(await db.select().from(printLabels).where(eq(printLabels.printId, p.id))).toHaveLength(1);
  });
});
