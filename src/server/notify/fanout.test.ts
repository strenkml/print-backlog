import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, notifications, user } from "@/db/schema";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { type NtfyMock, startNtfyMock } from "@/test/ntfy-mock";
import { resetDb } from "@/test/db";
import { createPrint, deletePrint, movePrint, updatePrint } from "@/server/services/prints";
import { bus } from "./bus";
import { settleDeliveries } from "./deliver";

let mock: NtfyMock;
beforeAll(async () => {
  mock = await startNtfyMock();
});
afterAll(async () => {
  await mock.close();
});

type Board = Awaited<ReturnType<typeof makeBoard>>;
let board: Board;
beforeEach(async () => {
  await resetDb();
  board = await makeBoard();
  mock.requests.length = 0;
  mock.respond = "ok";
  await db.update(appSettings).set({ ntfyServerUrl: mock.url });
});

const rowsFor = (userId: string) => db.select().from(notifications).where(eq(notifications.recipientId, userId));
async function withTopic<T extends { id: string }>(u: T, topic: string) {
  await db.update(user).set({ ntfyTopic: topic }).where(eq(user.id, u.id));
  return u;
}

describe("notification fan-out through the print service", () => {
  it("Dad creates a print: admin gets one row and one push, Dad gets none", async () => {
    const matt = await withTopic(await makeUser("admin"), "matt-topic");
    const dad = await withTopic(await makeUser("member"), "dad-topic");
    const p = await createPrint(dad, validInput({ title: "Hook" }));
    await settleDeliveries();
    expect(await rowsFor(matt.id)).toHaveLength(1);
    expect(await rowsFor(dad.id)).toHaveLength(0);
    expect(mock.requests).toHaveLength(1);
    expect(mock.requests[0].body).toMatchObject({ topic: "matt-topic" });
    expect(String(mock.requests[0].body.message)).toContain("Hook");
    expect(String(mock.requests[0].body.click)).toContain(`/prints/${p.id}`);
  });

  it("sends each person's own priority for an event, falling back to the standard", async () => {
    const matt = await withTopic(await makeUser("admin"), "matt-topic");
    await withTopic(await makeUser("admin"), "mom-topic");
    const dad = await makeUser("member");
    await db.update(user).set({ ntfyPriorities: { created: 1 } }).where(eq(user.id, matt.id));
    await createPrint(dad, validInput({ title: "Hook", priority: "urgent" }));
    await settleDeliveries();
    const byTopic = Object.fromEntries(mock.requests.map((r) => [r.body.topic, r.body.priority]));
    expect(byTopic).toEqual({ "matt-topic": 1, "mom-topic": 4 }); // mom keeps the urgent bump
  });

  it("Matt moves it into Printing: Dad gets a row and a push; Matt is not notified of his own move", async () => {
    const matt = await withTopic(await makeUser("admin"), "matt-topic");
    const dad = await withTopic(await makeUser("member"), "dad-topic");
    const p = await createPrint(dad, validInput({ title: "Hook" }));
    await settleDeliveries();
    mock.requests.length = 0;
    const printing = board.find((c) => c.name === "Printing")!;
    await movePrint(matt, p.id, { columnId: printing.id, beforeId: null });
    await settleDeliveries();
    expect(await rowsFor(dad.id)).toHaveLength(1);
    expect(await rowsFor(matt.id)).toHaveLength(1); // only the earlier "created"
    expect(mock.requests).toHaveLength(1);
    expect(mock.requests[0].body).toMatchObject({ topic: "dad-topic" });
  });

  it("emits to the bus for the recipient only", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    const seen: Record<string, number> = { matt: 0, dad: 0 };
    const offM = bus.subscribe(matt.id, () => void seen.matt++);
    const offD = bus.subscribe(dad.id, () => void seen.dad++);
    await createPrint(dad, validInput());
    await settleDeliveries();
    offM();
    offD();
    expect(seen).toEqual({ matt: 1, dad: 0 });
  });

  it("does not deliver anything when the transaction fails", async () => {
    const dad = await makeUser("member");
    await makeUser("admin");
    await expect(createPrint(dad, validInput({ labelIds: ["00000000-0000-0000-0000-000000000000"] }))).rejects.toThrow();
    await settleDeliveries();
    expect(await db.select().from(notifications)).toHaveLength(0);
    expect(mock.requests).toHaveLength(0);
  });

  it("notifies admins about edits and deletes by a member", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput({ color: "black" }));
    await updatePrint(dad, p.id, validInput({ color: "red" }));
    await deletePrint(dad, p.id);
    await settleDeliveries();
    expect(await rowsFor(matt.id)).toHaveLength(3);
  });

  it("an unreachable ntfy server never fails or slows the user action", async () => {
    await db.update(appSettings).set({ ntfyServerUrl: "http://127.0.0.1:1" });
    const matt = await withTopic(await makeUser("admin"), "matt-topic");
    const dad = await makeUser("member");
    const t0 = Date.now();
    await createPrint(dad, validInput());
    expect(Date.now() - t0).toBeLessThan(2000);
    await settleDeliveries();
    expect(await rowsFor(matt.id)).toHaveLength(1);
  });

  it("a hanging ntfy server does not delay the action (push is after commit and not awaited)", async () => {
    mock.respond = "hang";
    await withTopic(await makeUser("admin"), "matt-topic");
    const dad = await makeUser("member");
    const t0 = Date.now();
    await createPrint(dad, validInput());
    expect(Date.now() - t0).toBeLessThan(1500);
    await settleDeliveries();
  }, 10000);
});
