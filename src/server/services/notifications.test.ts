import { beforeEach, describe, expect, it } from "vitest";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import { settleDeliveries } from "@/server/notify/deliver";
import { listNotifications, markRead, unreadCount } from "./notifications";
import { createPrint, updatePrint } from "./prints";

beforeEach(async () => {
  await resetDb();
  await makeBoard();
});

describe("notification service", () => {
  it("lists newest first with a readable summary, and counts unread", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput({ title: "Hook", color: "black" }));
    await updatePrint(dad, p.id, validInput({ title: "Hook", color: "red" }));
    await settleDeliveries();
    const list = await listNotifications(matt, {});
    expect(list.map((n) => n.type)).toEqual(["updated", "created"]);
    expect(list[0]).toMatchObject({ printId: p.id, printTitle: "Hook", actorName: dad.username, readAt: null });
    expect(list[0].summary).toContain("Hook");
    expect(await unreadCount(matt)).toBe(2);
  });

  it("markRead marks given ids or all, only for the caller", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    await createPrint(dad, validInput({ title: "A" }));
    await createPrint(dad, validInput({ title: "B" }));
    await settleDeliveries();
    const [first] = await listNotifications(matt, {});
    await markRead(matt, [first.id]);
    expect(await unreadCount(matt)).toBe(1);
    expect((await listNotifications(matt, { unreadOnly: true })).map((n) => n.id)).not.toContain(first.id);
    await markRead(dad, "all"); // dad has none; must not touch matt's
    expect(await unreadCount(matt)).toBe(1);
    await markRead(matt, "all");
    expect(await unreadCount(matt)).toBe(0);
  });

  it("cannot mark another user's notification read", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    await createPrint(dad, validInput());
    await settleDeliveries();
    const [n] = await listNotifications(matt, {});
    await markRead(dad, [n.id]);
    expect(await unreadCount(matt)).toBe(1);
  });

  it("ignores malformed ids instead of failing", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    await createPrint(dad, validInput());
    await settleDeliveries();
    await expect(markRead(matt, ["not-a-uuid"])).resolves.toBeUndefined();
    expect(await unreadCount(matt)).toBe(1);
  });

  it("respects limit", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    for (let i = 0; i < 5; i++) await createPrint(dad, validInput({ title: `P${i}` }));
    await settleDeliveries();
    expect(await listNotifications(matt, { limit: 3 })).toHaveLength(3);
  });
});
