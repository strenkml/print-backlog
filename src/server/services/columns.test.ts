import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { prints } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/authz";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import { createColumn, deleteColumn, renameColumn, reorderColumns, updateColumnFlags } from "./columns";
import { listColumns } from "./lookups";
import { createPrint, movePrint } from "./prints";

let cols: Awaited<ReturnType<typeof makeBoard>>;
beforeEach(async () => {
  await resetDb();
  cols = await makeBoard();
});
const names = async () => (await listColumns()).map((c) => c.name);

describe("columns: permissions", () => {
  it("every function is admin-only", async () => {
    const dad = await makeUser("member");
    const id = cols[0].id;
    await expect(createColumn(dad, { name: "X" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(renameColumn(dad, id, "X")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(reorderColumns(dad, cols.map((c) => c.id))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateColumnFlags(dad, id, { isDone: true })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteColumn(dad, id)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await names()).toEqual(["Backlog", "Ready", "Printing", "Done"]);
  });
});

describe("columns: admin", () => {
  it("creates a column at the end, trimming the name", async () => {
    const matt = await makeUser("admin");
    const c = await createColumn(matt, { name: "  Waiting  " });
    expect(c.name).toBe("Waiting");
    expect((await listColumns()).at(-1)?.id).toBe(c.id);
  });

  it("rejects an empty or very long name", async () => {
    const matt = await makeUser("admin");
    await expect(createColumn(matt, { name: "   " })).rejects.toBeInstanceOf(ValidationError);
    await expect(createColumn(matt, { name: "x".repeat(61) })).rejects.toBeInstanceOf(ValidationError);
    await expect(renameColumn(matt, cols[0].id, "")).rejects.toBeInstanceOf(ValidationError);
  });

  it("renames, and 404s for an unknown or malformed id", async () => {
    const matt = await makeUser("admin");
    await renameColumn(matt, cols[0].id, "Ideas");
    expect((await names())[0]).toBe("Ideas");
    await expect(renameColumn(matt, "00000000-0000-0000-0000-000000000000", "x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(renameColumn(matt, "nope", "x")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("persists a new order", async () => {
    const matt = await makeUser("admin");
    const [a, b, c, d] = cols.map((x) => x.id);
    await reorderColumns(matt, [d, c, b, a]);
    expect(await names()).toEqual(["Done", "Printing", "Ready", "Backlog"]);
  });

  it("rejects a reorder that omits, repeats or invents a column", async () => {
    const matt = await makeUser("admin");
    const ids = cols.map((x) => x.id);
    await expect(reorderColumns(matt, ids.slice(1))).rejects.toBeInstanceOf(ValidationError);
    await expect(reorderColumns(matt, [ids[0], ...ids])).rejects.toBeInstanceOf(ValidationError);
    await expect(reorderColumns(matt, [...ids.slice(1), "00000000-0000-0000-0000-000000000000"])).rejects.toBeInstanceOf(ValidationError);
    expect(await names()).toEqual(["Backlog", "Ready", "Printing", "Done"]);
  });

  it("updates flags; several columns may be isDone", async () => {
    const matt = await makeUser("admin");
    await updateColumnFlags(matt, cols[1].id, { isDone: true, notifyRequester: true });
    const after = await listColumns();
    expect(after.filter((c) => c.isDone)).toHaveLength(2);
    expect(after[1]).toMatchObject({ isDone: true, notifyRequester: true });
  });

  it("new prints still land in the first column after a reorder", async () => {
    const matt = await makeUser("admin");
    await reorderColumns(matt, [cols[3].id, cols[0].id, cols[1].id, cols[2].id]);
    const p = await createPrint(matt, validInput());
    expect(p.columnId).toBe(cols[3].id);
  });
});

describe("deleteColumn", () => {
  it("throws while the column holds a print, including an archived one", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await expect(deleteColumn(matt, cols[0].id)).rejects.toBeInstanceOf(ValidationError);
    await db.update(prints).set({ archivedAt: new Date() }).where(eq(prints.id, p.id));
    await expect(deleteColumn(matt, cols[0].id)).rejects.toBeInstanceOf(ValidationError);
    expect(await names()).toHaveLength(4);
  });

  it("deletes an empty column", async () => {
    const matt = await makeUser("admin");
    await deleteColumn(matt, cols[1].id);
    expect(await names()).toEqual(["Backlog", "Printing", "Done"]);
  });

  it("is blocked, with a clear error, while only soft-deleted prints remain", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await db.update(prints).set({ deletedAt: new Date() }).where(eq(prints.id, p.id));
    await expect(deleteColumn(matt, cols[0].id)).rejects.toBeInstanceOf(ValidationError);
  });

  it("refuses to delete the last remaining column", async () => {
    const matt = await makeUser("admin");
    for (const c of cols.slice(1)) await deleteColumn(matt, c.id);
    await expect(deleteColumn(matt, cols[0].id)).rejects.toBeInstanceOf(ValidationError);
    expect(await names()).toEqual(["Backlog"]);
  });

  it("works after a card was moved away", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await movePrint(matt, p.id, { columnId: cols[1].id, beforeId: null });
    await deleteColumn(matt, cols[0].id);
    expect((await listColumns()).map((c) => c.id)).not.toContain(cols[0].id);
  });
});

describe("where new prints start", () => {
  it("the seeded board starts new prints in Ready", async () => {
    await resetDb();
    await (await import("@/db/seed")).seedBase(db);
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    const ready = (await listColumns()).find((c) => c.name === "Ready")!;
    expect(p.columnId).toBe(ready.id);
  });

  it("falls back to the first column when none is marked", async () => {
    const dad = await makeUser("member");
    expect((await createPrint(dad, validInput())).columnId).toBe(cols[0].id);
  });

  it("marking a column moves the flag off the others and applies to new prints", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    await updateColumnFlags(matt, cols[1].id, { startsHere: true });
    await updateColumnFlags(matt, cols[2].id, { startsHere: true });
    expect((await listColumns()).filter((c) => c.startsHere).map((c) => c.name)).toEqual(["Printing"]);
    expect((await createPrint(dad, validInput())).columnId).toBe(cols[2].id);
    await updateColumnFlags(matt, cols[2].id, { startsHere: false });
    expect((await createPrint(dad, validInput())).columnId).toBe(cols[0].id);
  });
});
