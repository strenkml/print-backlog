import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { type PrintEventRow, type PrintEventType } from "@/server/services/events";
import { boardColumns, printEvents, prints, user } from "@/db/schema";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import { createPrint } from "@/server/services/prints";
import { recipientsFor } from "./recipients";

type Board = Awaited<ReturnType<typeof makeBoard>>;
let board: Board;

beforeEach(async () => {
  await resetDb();
  board = await makeBoard();
});

async function eventOf(
  printId: string,
  actorId: string | null,
  type: PrintEventType,
  meta: Record<string, unknown> = {},
): Promise<PrintEventRow> {
  const [e] = await db.insert(printEvents).values({ printId, actorId, type, meta }).returning();
  return e;
}
const printRow = async (id: string) => (await db.select().from(prints).where(eq(prints.id, id)))[0];

async function setup() {
  const matt = await makeUser("admin");
  const dad = await makeUser("member");
  const sis = await makeUser("member");
  const p = await createPrint(dad, validInput({ title: "Hook" }));
  return { matt, dad, sis, p };
}

describe("recipientsFor", () => {
  it("sends member-created and member-edited prints to admins only, never to the actor or other members", async () => {
    const { matt, dad, p } = await setup();
    for (const type of ["created", "updated", "deleted"] as const) {
      const e = await eventOf(p.id, dad.id, type);
      expect(await recipientsFor(db, e, await printRow(p.id))).toEqual([matt.id]);
    }
  });

  it("excludes an admin actor and includes other admins", async () => {
    const { matt, p } = await setup();
    const matt2 = await makeUser("admin");
    const e = await eventOf(p.id, matt.id, "updated");
    expect(await recipientsFor(db, e, await printRow(p.id))).toEqual([matt2.id]);
  });

  it("tells the requester when a card moves into a notifyRequester column, not otherwise", async () => {
    const { matt, dad, p } = await setup();
    const printing = board.find((c) => c.name === "Printing")!;
    const ready = board.find((c) => c.name === "Ready")!;
    const into = await eventOf(p.id, matt.id, "moved", { toColumnId: printing.id });
    expect(await recipientsFor(db, into, await printRow(p.id))).toEqual([dad.id]);
    const other = await eventOf(p.id, matt.id, "moved", { toColumnId: ready.id });
    expect(await recipientsFor(db, other, await printRow(p.id))).toEqual([]);
  });

  it("routes comments: member comment -> admins; admin comment -> requester", async () => {
    const { matt, dad, p } = await setup();
    const byDad = await eventOf(p.id, dad.id, "commented");
    expect(await recipientsFor(db, byDad, await printRow(p.id))).toEqual([matt.id]);
    const byMatt = await eventOf(p.id, matt.id, "commented");
    expect(await recipientsFor(db, byMatt, await printRow(p.id))).toEqual([dad.id]);
  });

  it("routes needs-info: set -> requester; answered (cleared by requester) -> admins", async () => {
    const { matt, dad, p } = await setup();
    const set = await eventOf(p.id, matt.id, "needs_info_set");
    expect(await recipientsFor(db, set, await printRow(p.id))).toEqual([dad.id]);
    const cleared = await eventOf(p.id, dad.id, "needs_info_cleared");
    expect(await recipientsFor(db, cleared, await printRow(p.id))).toEqual([matt.id]);
  });

  it("notifies nobody for archive, restore and duplicate events", async () => {
    const { matt, p } = await setup();
    for (const type of ["archived", "restored", "duplicated"] as const) {
      const e = await eventOf(p.id, matt.id, type);
      expect(await recipientsFor(db, e, await printRow(p.id))).toEqual([]);
    }
    const sys = await eventOf(p.id, null, "archived", { auto: true });
    expect(await recipientsFor(db, sys, await printRow(p.id))).toEqual([]);
  });

  it("honours per-user toggles and skips banned users", async () => {
    const { matt, dad, p } = await setup();
    await db.update(user).set({ notifyPrefs: { updated: false } }).where(eq(user.id, matt.id));
    const upd = await eventOf(p.id, dad.id, "updated");
    expect(await recipientsFor(db, upd, await printRow(p.id))).toEqual([]);
    const created = await eventOf(p.id, dad.id, "created");
    expect(await recipientsFor(db, created, await printRow(p.id))).toEqual([matt.id]);
    await db.update(user).set({ banned: true }).where(eq(user.id, matt.id));
    expect(await recipientsFor(db, created, await printRow(p.id))).toEqual([]);
  });

  it("does not notify a requester about an event they caused, even on a notifyRequester move", async () => {
    const { dad, p } = await setup();
    const printing = board.find((c) => c.name === "Printing")!;
    const e = await eventOf(p.id, dad.id, "moved", { toColumnId: printing.id });
    expect(await recipientsFor(db, e, await printRow(p.id))).toEqual([]);
    void boardColumns;
  });
});
