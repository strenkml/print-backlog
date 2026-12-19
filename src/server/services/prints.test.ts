import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { attachments, labels, printEvents, printLabels, prints, user } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/authz";
import { addComment } from "./comments";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import { countDrafts, createPrint, deletePrint, getPrint, listBoard, listDrafts, movePrint, publishPrint, updatePrint } from "./prints";

type Board = Awaited<ReturnType<typeof makeBoard>>;
let board: Board;
let backlog: Board[number], ready: Board[number], printing: Board[number], done: Board[number];

beforeEach(async () => {
  await resetDb();
  board = await makeBoard();
  [backlog, ready, printing, done] = board;
});

const eventsFor = (printId: string) => db.select().from(printEvents).where(eq(printEvents.printId, printId));

describe("createPrint", () => {
  it("puts the print at the end of the first column and writes one created event", async () => {
    const dad = await makeUser("member");
    const a = await createPrint(dad, validInput({ title: "A" }));
    const b = await createPrint(dad, validInput({ title: "B" }));
    expect(a.columnId).toBe(backlog.id);
    expect(a.requesterId).toBe(dad.id);
    expect(a.position < b.position).toBe(true);
    const ev = await eventsFor(a.id);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: "created", actorId: dad.id });
  });

  it("rejects a member without canCreate and writes nothing", async () => {
    const dad = await makeUser("member", { canCreate: false });
    await expect(createPrint(dad, validInput())).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.select().from(prints)).toHaveLength(0);
    expect(await db.select().from(printEvents)).toHaveLength(0);
  });

  it("rejects invalid input", async () => {
    const dad = await makeUser("member");
    await expect(createPrint(dad, validInput({ title: "" }))).rejects.toThrow();
  });

  it("ignores admin-only fields from a member and keeps them from an admin", async () => {
    const [printer] = await db.insert((await import("@/db/schema")).printers).values({ name: "MK4" }).returning();
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const input = validInput({ printerId: printer.id, estMinutes: 90, estGrams: 40 });
    const fromDad = await createPrint(dad, input);
    expect(fromDad).toMatchObject({ printerId: null, estMinutes: null, estGrams: null });
    const fromMatt = await createPrint(matt, input);
    expect(fromMatt).toMatchObject({ printerId: printer.id, estMinutes: 90, estGrams: 40 });
  });

  it("lets an admin file a print under someone else, and ignores that from a member", async () => {
    const dad = await makeUser("member");
    const mom = await makeUser("member");
    const matt = await makeUser("admin");
    const forDad = await createPrint(matt, validInput({ requesterId: dad.id }));
    expect(forDad.requesterId).toBe(dad.id);
    const [ev] = await eventsFor(forDad.id);
    expect(ev.actorId).toBe(matt.id);
    const mine = await createPrint(matt, validInput({ requesterId: matt.id }));
    expect(mine.requesterId).toBe(matt.id);
    const sneaky = await createPrint(dad, validInput({ requesterId: mom.id }));
    expect(sneaky.requesterId).toBe(dad.id);
  });

  it("rejects an unknown or disabled owner", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    await expect(createPrint(matt, validInput({ requesterId: "nobody" }))).rejects.toBeInstanceOf(ValidationError);
    await db.update(user).set({ banned: true }).where(eq(user.id, dad.id));
    await expect(createPrint(matt, validInput({ requesterId: dad.id }))).rejects.toBeInstanceOf(ValidationError);
    expect(await db.select().from(prints)).toHaveLength(0);
  });

  it("stores labels", async () => {
    const [l] = await db.insert(labels).values({ name: "gift" }).returning();
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput({ labelIds: [l.id] }));
    expect(p.labelIds).toEqual([l.id]);
  });
});

describe("getPrint visibility", () => {
  it("hides another member's print as NotFound; admin and canViewAll can see it", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const matt = await makeUser("admin");
    const watcher = await makeUser("member", { canViewAll: true });
    const p = await createPrint(dad, validInput());
    await expect(getPrint(sis, p.id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await getPrint(dad, p.id)).id).toBe(p.id);
    expect((await getPrint(matt, p.id)).id).toBe(p.id);
    expect((await getPrint(watcher, p.id)).id).toBe(p.id);
  });

  it("returns NotFound for unknown and malformed ids", async () => {
    const matt = await makeUser("admin");
    await expect(getPrint(matt, "00000000-0000-0000-0000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getPrint(matt, "not-a-uuid")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("updatePrint", () => {
  it("records an updated event whose diff has the color change", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput({ color: "black" }));
    const updated = await updatePrint(dad, p.id, validInput({ color: "red" }));
    expect(updated.color).toBe("red");
    const ev = (await eventsFor(p.id)).filter((e) => e.type === "updated");
    expect(ev).toHaveLength(1);
    expect(ev[0].diff).toEqual([{ field: "color", from: "black", to: "red" }]);
  });

  it("writes no event when nothing changed", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput({ color: "black" }));
    await updatePrint(dad, p.id, validInput({ color: "black" }));
    expect((await eventsFor(p.id)).filter((e) => e.type === "updated")).toHaveLength(0);
  });

  it("records label changes", async () => {
    const [l] = await db.insert(labels).values({ name: "gift" }).returning();
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await updatePrint(dad, p.id, validInput({ labelIds: [l.id] }));
    const rows = await db.select().from(printLabels).where(and(eq(printLabels.printId, p.id)));
    expect(rows).toHaveLength(1);
    const ev = (await eventsFor(p.id)).find((e) => e.type === "updated");
    expect(ev?.diff).toEqual([{ field: "labels", from: [], to: [l.id] }]);
  });

  it("rejects a member without canEditOwn", async () => {
    const dad = await makeUser("member", { canEditOwn: false });
    const p = await createPrint(dad, validInput());
    await expect(updatePrint(dad, p.id, validInput({ title: "new" }))).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getPrint(dad, p.id)).title).toBe("Bracket");
  });

  it("is Forbidden (not NotFound) for a canViewAll member editing someone else's print", async () => {
    const dad = await makeUser("member");
    const watcher = await makeUser("member", { canViewAll: true });
    const p = await createPrint(dad, validInput());
    await expect(updatePrint(watcher, p.id, validInput({ title: "x" }))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("is NotFound for a member editing a print they cannot see", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await expect(updatePrint(sis, p.id, validInput({ title: "x" }))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("does not let a member change admin-only fields", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const after = await updatePrint(dad, p.id, validInput({ estMinutes: 500 }));
    expect(after.estMinutes).toBeNull();
  });
});

describe("movePrint", () => {
  it("rejects a member without canMove and writes nothing", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await expect(movePrint(dad, p.id, { columnId: ready.id, beforeId: null })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getPrint(dad, p.id)).columnId).toBe(backlog.id);
    expect((await eventsFor(p.id)).filter((e) => e.type === "moved")).toHaveLength(0);
  });

  it("records a moved event with from/to column ids", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    const moved = await movePrint(matt, p.id, { columnId: printing.id, beforeId: null });
    expect(moved.columnId).toBe(printing.id);
    const ev = (await eventsFor(p.id)).filter((e) => e.type === "moved");
    expect(ev).toHaveLength(1);
    expect(ev[0].meta).toMatchObject({ fromColumnId: backlog.id, toColumnId: printing.id });
    expect(ev[0].diff).toEqual([{ field: "column", from: "Backlog", to: "Printing" }]);
  });

  it("reordering inside one column writes no moved event", async () => {
    const matt = await makeUser("admin");
    const a = await createPrint(matt, validInput({ title: "A" }));
    const b = await createPrint(matt, validInput({ title: "B" }));
    await movePrint(matt, b.id, { columnId: backlog.id, beforeId: a.id });
    expect((await eventsFor(b.id)).filter((e) => e.type === "moved")).toHaveLength(0);
    const col = (await listBoard(matt, {})).columns[0];
    expect(col.cards.map((c) => c.title)).toEqual(["B", "A"]);
  });

  it("sets completedAt entering a done column and clears it on leaving", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    const finished = await movePrint(matt, p.id, { columnId: done.id, beforeId: null });
    expect(finished.completedAt).toBeInstanceOf(Date);
    const reopened = await movePrint(matt, p.id, { columnId: ready.id, beforeId: null });
    expect(reopened.completedAt).toBeNull();
  });

  it("allows a member with canMove on their own print but hides others' as NotFound", async () => {
    const dad = await makeUser("member", { canMove: true });
    const sis = await makeUser("member", { canMove: true });
    const p = await createPrint(dad, validInput());
    expect((await movePrint(dad, p.id, { columnId: ready.id, beforeId: null })).columnId).toBe(ready.id);
    await expect(movePrint(sis, p.id, { columnId: backlog.id, beforeId: null })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects an unknown column and a beforeId from another column", async () => {
    const matt = await makeUser("admin");
    const a = await createPrint(matt, validInput());
    const b = await createPrint(matt, validInput());
    await expect(
      movePrint(matt, a.id, { columnId: "00000000-0000-0000-0000-000000000000", beforeId: null }),
    ).rejects.toThrow();
    await expect(movePrint(matt, a.id, { columnId: ready.id, beforeId: b.id })).rejects.toThrow();
  });
});

describe("move ordering", () => {
  // Small deterministic PRNG so a failure is reproducible.
  function rng(seed: number) {
    return () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
  }

  it("keeps unique, correctly ordered positions through 50 random moves", async () => {
    const matt = await makeUser("admin");
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) ids.push((await createPrint(matt, validInput({ title: `P${i}` }))).id);
    const cols = [backlog, ready];
    const model: Record<string, string[]> = { [backlog.id]: [...ids], [ready.id]: [] };
    const rand = rng(42);

    for (let n = 0; n < 50; n++) {
      const id = ids[Math.floor(rand() * ids.length)];
      const target = cols[Math.floor(rand() * cols.length)];
      for (const c of cols) model[c.id] = model[c.id].filter((x) => x !== id);
      const slot = Math.floor(rand() * (model[target.id].length + 1));
      const beforeId = model[target.id][slot] ?? null;
      await movePrint(matt, id, { columnId: target.id, beforeId });
      model[target.id].splice(slot, 0, id);
    }

    const result = await listBoard(matt, {});
    for (const c of cols) {
      const col = result.columns.find((x) => x.id === c.id)!;
      expect(col.cards.map((x) => x.id)).toEqual(model[c.id]);
      expect(new Set(col.cards.map((x) => x.position)).size).toBe(col.cards.length);
    }
  });

  it("gives concurrent moves into the same slot distinct positions", async () => {
    const matt = await makeUser("admin");
    const anchor = await createPrint(matt, validInput({ title: "anchor" }));
    await movePrint(matt, anchor.id, { columnId: ready.id, beforeId: null });
    const a = await createPrint(matt, validInput({ title: "A" }));
    const b = await createPrint(matt, validInput({ title: "B" }));
    await Promise.all([
      movePrint(matt, a.id, { columnId: ready.id, beforeId: anchor.id }),
      movePrint(matt, b.id, { columnId: ready.id, beforeId: anchor.id }),
    ]);
    const col = (await listBoard(matt, {})).columns.find((c) => c.id === ready.id)!;
    expect(col.cards).toHaveLength(3);
    expect(new Set(col.cards.map((c) => c.position)).size).toBe(3);
    expect(col.cards[2].id).toBe(anchor.id);
  });

  it("gives concurrent creates distinct positions", async () => {
    const dad = await makeUser("member");
    const created = await Promise.all(
      Array.from({ length: 6 }, (_, i) => createPrint(dad, validInput({ title: `C${i}` }))),
    );
    expect(new Set(created.map((c) => c.position)).size).toBe(6);
  });
});

describe("deletePrint", () => {
  it("soft-deletes: gone from the board and getPrint, history rows remain", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await deletePrint(dad, p.id);
    await expect(getPrint(dad, p.id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listBoard(dad, {})).columns.flatMap((c) => c.cards)).toHaveLength(0);
    const ev = await eventsFor(p.id);
    expect(ev.map((e) => e.type).sort()).toEqual(["created", "deleted"]);
    const [row] = await db.select().from(prints).where(eq(prints.id, p.id));
    expect(row.deletedAt).toBeInstanceOf(Date);
  });

  it("is Forbidden without canDeleteOwn and NotFound for others' prints", async () => {
    const dad = await makeUser("member", { canDeleteOwn: false });
    const sis = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await expect(deletePrint(dad, p.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deletePrint(sis, p.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("listBoard", () => {
  it("returns columns in board order", async () => {
    const matt = await makeUser("admin");
    const { columns } = await listBoard(matt, {});
    expect(columns.map((c) => c.name)).toEqual(["Backlog", "Ready", "Printing", "Done"]);
  });

  it("shows a default member only their own prints; admin sees all", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const matt = await makeUser("admin");
    await createPrint(dad, validInput({ title: "dad's" }));
    await createPrint(sis, validInput({ title: "sis's" }));
    const titles = async (a: typeof dad) => (await listBoard(a, {})).columns.flatMap((c) => c.cards.map((x) => x.title));
    expect(await titles(dad)).toEqual(["dad's"]);
    expect((await titles(matt)).sort()).toEqual(["dad's", "sis's"]);
  });

  it("searches title and description case-insensitively and treats % literally", async () => {
    const matt = await makeUser("admin");
    await createPrint(matt, validInput({ title: "Phone Stand" }));
    await createPrint(matt, validInput({ title: "Hook", description: "for the GARAGE wall" }));
    await createPrint(matt, validInput({ title: "100% fill" }));
    const find = async (q: string) =>
      (await listBoard(matt, { q })).columns.flatMap((c) => c.cards.map((x) => x.title)).sort();
    expect(await find("phone")).toEqual(["Phone Stand"]);
    expect(await find("garage")).toEqual(["Hook"]);
    expect(await find("%")).toEqual(["100% fill"]);
  });

  it("filters by requester, material, priority and needsInfo", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    await createPrint(dad, validInput({ title: "petg-urgent", material: "petg", priority: "urgent" }));
    await createPrint(matt, validInput({ title: "pla-normal" }));
    const titles = async (f: Parameters<typeof listBoard>[1]) =>
      (await listBoard(matt, f)).columns.flatMap((c) => c.cards.map((x) => x.title));
    expect(await titles({ requesterId: dad.id })).toEqual(["petg-urgent"]);
    expect(await titles({ material: "pla" })).toEqual(["pla-normal"]);
    expect(await titles({ priority: "urgent" })).toEqual(["petg-urgent"]);
    expect(await titles({ needsInfo: true })).toEqual([]);
  });

  it("gives each card the id of its first image attachment as thumbnailId", async () => {
    const dad = await makeUser("member");
    const withImg = await createPrint(dad, validInput({ title: "with" }));
    const withModel = await createPrint(dad, validInput({ title: "model only" }));
    const base = { uploaderId: dad.id, size: 1, storagePath: "x" };
    await db.insert(attachments).values({ ...base, printId: withModel.id, filename: "a.stl", mime: "model/stl", kind: "model" });
    const [second] = await db
      .insert(attachments)
      .values({ ...base, printId: withImg.id, filename: "b.png", mime: "image/png", kind: "image", createdAt: new Date("2026-01-02") })
      .returning();
    const [first] = await db
      .insert(attachments)
      .values({ ...base, printId: withImg.id, filename: "a.png", mime: "image/png", kind: "image", createdAt: new Date("2026-01-01") })
      .returning();
    const cards = (await listBoard(dad, {})).columns.flatMap((c) => c.cards);
    expect(cards.find((c) => c.title === "with")?.thumbnailId).toBe(first.id);
    expect(cards.find((c) => c.title === "with")?.thumbnailId).not.toBe(second.id);
    expect(cards.find((c) => c.title === "model only")?.thumbnailId).toBeNull();
  });

  it("excludes archived prints unless includeArchived", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput());
    await db.update(prints).set({ archivedAt: new Date() }).where(eq(prints.id, p.id));
    expect((await listBoard(matt, {})).columns.flatMap((c) => c.cards)).toHaveLength(0);
    expect((await listBoard(matt, { includeArchived: true })).columns.flatMap((c) => c.cards)).toHaveLength(1);
  });

  it("archivedOnly lists only archived prints", async () => {
    const matt = await makeUser("admin");
    const live = await createPrint(matt, validInput({ title: "live" }));
    const old = await createPrint(matt, validInput({ title: "old" }));
    await db.update(prints).set({ archivedAt: new Date() }).where(eq(prints.id, old.id));
    const titles = async (f: object) => (await listBoard(matt, f)).columns.flatMap((c) => c.cards).map((c) => c.title).sort();
    expect(await titles({ archivedOnly: true })).toEqual(["old"]);
    expect(await titles({ includeArchived: true })).toEqual(["live", "old"]);
    expect(await titles({})).toEqual(["live"]);
    void live;
  });

  it("a member sees only their own archived prints", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const mine = await createPrint(dad, validInput({ title: "mine" }));
    const hers = await createPrint(sis, validInput({ title: "hers" }));
    await db.update(prints).set({ archivedAt: new Date() }).where(eq(prints.id, mine.id));
    await db.update(prints).set({ archivedAt: new Date() }).where(eq(prints.id, hers.id));
    const titles = async (who: typeof dad) =>
      (await listBoard(who, { archivedOnly: true })).columns.flatMap((c) => c.cards).map((c) => c.title);
    expect(await titles(dad)).toEqual(["mine"]);
    expect(await titles(sis)).toEqual(["hers"]);
  });

  it("archived prints still respect search filters", async () => {
    const matt = await makeUser("admin");
    const a = await createPrint(matt, validInput({ title: "Phone stand" }));
    const b = await createPrint(matt, validInput({ title: "Shelf bracket" }));
    await db.update(prints).set({ archivedAt: new Date() }).where(eq(prints.id, a.id));
    await db.update(prints).set({ archivedAt: new Date() }).where(eq(prints.id, b.id));
    const cards = (await listBoard(matt, { archivedOnly: true, q: "shelf" })).columns.flatMap((c) => c.cards);
    expect(cards.map((c) => c.title)).toEqual(["Shelf bracket"]);
  });
});

describe("admin column choice", () => {
  it("lets an admin start a print in any column, and ignores it from a member", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    const inPrinting = await createPrint(matt, validInput({ columnId: printing.id }));
    expect(inPrinting.columnId).toBe(printing.id);
    const fromDad = await createPrint(dad, validInput({ columnId: printing.id }));
    expect(fromDad.columnId).toBe(backlog.id);
  });

  it("stamps completedAt when an admin starts a print in a done column", async () => {
    const matt = await makeUser("admin");
    const p = await createPrint(matt, validInput({ columnId: done.id }));
    expect(p.completedAt).not.toBeNull();
  });

  it("rejects an unknown column", async () => {
    const matt = await makeUser("admin");
    await expect(createPrint(matt, validInput({ columnId: "00000000-0000-4000-8000-000000000000" }))).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("drafts", () => {
  const boardIds = async (actor: Awaited<ReturnType<typeof makeUser>>) =>
    (await listBoard(actor, {})).columns.flatMap((c) => c.cards.map((k) => k.id));

  it("saves a draft that stays off the board and makes no history or notifications", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const d = await createPrint(dad, validInput({ title: "Later" }), { draft: true });
    expect(d.isDraft).toBe(true);
    expect(await boardIds(dad)).not.toContain(d.id);
    expect(await boardIds(matt)).not.toContain(d.id);
    expect(await eventsFor(d.id)).toHaveLength(0);
    expect((await listDrafts(dad)).map((x) => x.id)).toEqual([d.id]);
    expect(await countDrafts(dad)).toBe(1);
  });

  it("keeps a draft private to its owner and to admins", async () => {
    const dad = await makeUser("member");
    const mom = await makeUser("member");
    const viewer = await makeUser("member", { canViewAll: true });
    const matt = await makeUser("admin");
    const d = await createPrint(dad, validInput(), { draft: true });
    await expect(getPrint(mom, d.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getPrint(viewer, d.id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await getPrint(dad, d.id)).id).toBe(d.id);
    expect((await getPrint(matt, d.id)).id).toBe(d.id);
    expect(await listDrafts(viewer)).toHaveLength(0);
    expect(await listDrafts(matt)).toHaveLength(1);
  });

  it("edits a draft silently, then publishes it with one created event at the end of its column", async () => {
    const dad = await makeUser("member");
    const d = await createPrint(dad, validInput({ title: "Draft" }), { draft: true });
    const first = await createPrint(dad, validInput({ title: "Filed" }));
    await updatePrint(dad, d.id, validInput({ title: "Draft v2" }));
    expect(await eventsFor(d.id)).toHaveLength(0);

    const live = await updatePrint(dad, d.id, validInput({ title: "Draft v3" }), { publish: true });
    expect(live).toMatchObject({ isDraft: false, title: "Draft v3" });
    expect(live.position > first.position).toBe(true);
    const ev = await eventsFor(d.id);
    expect(ev.map((e) => e.type)).toEqual(["created"]);
    expect(await boardIds(dad)).toContain(d.id);
  });

  it("publishes an unchanged draft with publishPrint, and only the owner or an admin may", async () => {
    const dad = await makeUser("member");
    const mom = await makeUser("member", { canViewAll: true });
    const d = await createPrint(dad, validInput(), { draft: true });
    await expect(publishPrint(mom, d.id)).rejects.toBeInstanceOf(NotFoundError);
    const live = await publishPrint(dad, d.id);
    expect(live.isDraft).toBe(false);
    expect((await eventsFor(d.id)).map((e) => e.type)).toEqual(["created"]);
    // Publishing again does nothing.
    await publishPrint(dad, d.id);
    expect(await eventsFor(d.id)).toHaveLength(1);
  });

  it("lets an admin change a draft's owner and column, and ignores that from the owner", async () => {
    const dad = await makeUser("member");
    const mom = await makeUser("member");
    const matt = await makeUser("admin");
    const d = await createPrint(dad, validInput(), { draft: true });
    const byDad = await updatePrint(dad, d.id, validInput({ requesterId: mom.id, columnId: printing.id }));
    expect(byDad).toMatchObject({ requesterId: dad.id, columnId: backlog.id });

    const byMatt = await updatePrint(matt, d.id, validInput({ requesterId: mom.id, columnId: printing.id }));
    expect(byMatt).toMatchObject({ requesterId: mom.id, columnId: printing.id, isDraft: true });
    const live = await updatePrint(matt, d.id, validInput({ requesterId: mom.id, columnId: done.id }), { publish: true });
    expect(live).toMatchObject({ columnId: done.id, isDraft: false });
    expect(live.completedAt).not.toBeNull();
    await expect(updatePrint(matt, (await createPrint(dad, validInput(), { draft: true })).id, validInput({ columnId: "00000000-0000-4000-8000-000000000000" }))).rejects.toBeInstanceOf(ValidationError);
  });

  it("lets an admin reassign a filed print's owner, with a history entry, but not the owner", async () => {
    const dad = await makeUser("member");
    const mom = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    const before = (await eventsFor(p.id)).length;
    const byDad = await updatePrint(dad, p.id, validInput({ requesterId: mom.id }));
    expect(byDad.requesterId).toBe(dad.id);
    const byMatt = await updatePrint(matt, p.id, validInput({ requesterId: mom.id }));
    expect(byMatt.requesterId).toBe(mom.id);
    expect(byMatt.columnId).toBe(backlog.id);
    expect(await eventsFor(p.id)).toHaveLength(before + 1);
  });

  it("blocks moving a draft and deletes one without a history event", async () => {
    const dad = await makeUser("member", { canMove: true });
    const d = await createPrint(dad, validInput(), { draft: true });
    await expect(movePrint(dad, d.id, { columnId: ready.id, beforeId: null })).rejects.toBeInstanceOf(ValidationError);
    await expect(addComment(dad, d.id, "hello")).rejects.toBeInstanceOf(ValidationError);
    await deletePrint(dad, d.id);
    expect(await eventsFor(d.id)).toHaveLength(0);
    expect(await listDrafts(dad)).toHaveLength(0);
  });
});
