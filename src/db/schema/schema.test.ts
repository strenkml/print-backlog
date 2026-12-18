import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  attachments,
  boardColumns,
  comments,
  printEvents,
  printTableRows,
  prints,
  user,
} from "@/db/schema";
import { resetDb } from "@/test/db";

async function pgCode(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    return err.cause?.code ?? err.code;
  }
  return undefined;
}

async function seedBasics() {
  const [u] = await db
    .insert(user)
    .values({ id: "u1", name: "Dad", email: "dad@example.test", username: "dad" })
    .returning();
  const [col] = await db
    .insert(boardColumns)
    .values({ name: "Backlog", position: 0 })
    .returning();
  return { u, col };
}

beforeEach(async () => {
  await resetDb();
});

describe("schema", () => {
  it("rejects a print whose column does not exist (FK)", async () => {
    const { u } = await seedBasics();
    const code = await pgCode(
      db.insert(prints).values({
        title: "x",
        columnId: "00000000-0000-0000-0000-000000000000",
        position: "a0",
        requesterId: u.id,
      }),
    );
    expect(code).toBe("23503");
  });

  it("allows two columns with the same position", async () => {
    await db.insert(boardColumns).values([
      { name: "A", position: 1 },
      { name: "B", position: 1 },
    ]);
    const rows = await db.select().from(boardColumns);
    expect(rows).toHaveLength(2);
  });

  it("defaults quantity to 1 and priority to normal", async () => {
    const { u, col } = await seedBasics();
    const [p] = await db
      .insert(prints)
      .values({ title: "x", columnId: col.id, position: "a0", requesterId: u.id })
      .returning();
    expect(p.quantity).toBe(1);
    expect(p.priority).toBe("normal");
    expect(p.material).toBe("any");
  });

  it("cascades print deletion to table rows, comments and attachments", async () => {
    const { u, col } = await seedBasics();
    const [p] = await db
      .insert(prints)
      .values({ title: "x", columnId: col.id, position: "a0", requesterId: u.id })
      .returning();
    await db.insert(printTableRows).values({ printId: p.id, position: 0, values: {}, qty: 2 });
    await db.insert(comments).values({ printId: p.id, authorId: u.id, body: "hi" });
    await db.insert(attachments).values({
      printId: p.id,
      uploaderId: u.id,
      filename: "a.stl",
      mime: "model/stl",
      size: 1,
      storagePath: "abc",
      kind: "model",
    });
    await db.delete(prints).where(eq(prints.id, p.id));
    expect(await db.select().from(printTableRows)).toHaveLength(0);
    expect(await db.select().from(comments)).toHaveLength(0);
    expect(await db.select().from(attachments)).toHaveLength(0);
  });

  it("keeps history: a print with events cannot be hard-deleted", async () => {
    const { u, col } = await seedBasics();
    const [p] = await db
      .insert(prints)
      .values({ title: "x", columnId: col.id, position: "a0", requesterId: u.id })
      .returning();
    await db.insert(printEvents).values({ printId: p.id, actorId: u.id, type: "created" });
    const code = await pgCode(db.delete(prints).where(eq(prints.id, p.id)));
    expect(code).toBe("23503");
    expect(await db.select().from(printEvents)).toHaveLength(1);
  });

  it("enforces unique (columnId, position)", async () => {
    const { u, col } = await seedBasics();
    const base = { columnId: col.id, position: "a0", requesterId: u.id };
    await db.insert(prints).values({ title: "one", ...base });
    const code = await pgCode(db.insert(prints).values({ title: "two", ...base }));
    expect(code).toBe("23505");
  });

  it("orders positions bytewise (collate C), so 'Z' sorts before 'a'", async () => {
    const { u, col } = await seedBasics();
    await db.insert(prints).values([
      { title: "lower", columnId: col.id, position: "a0", requesterId: u.id },
      { title: "upper", columnId: col.id, position: "Zz", requesterId: u.id },
    ]);
    const rows = await db.select().from(prints).orderBy(prints.position);
    expect(rows.map((r) => r.title)).toEqual(["upper", "lower"]);
  });

  it("rejects printedCount above qty", async () => {
    const { u, col } = await seedBasics();
    const [p] = await db
      .insert(prints)
      .values({ title: "x", columnId: col.id, position: "a0", requesterId: u.id })
      .returning();
    const code = await pgCode(
      db.insert(printTableRows).values({ printId: p.id, position: 0, qty: 2, printedCount: 3 }),
    );
    expect(code).toBe("23514");
  });
});
