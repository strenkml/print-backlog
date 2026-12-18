import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { comments, printEvents } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/authz";
import { settleDeliveries } from "@/server/notify/deliver";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import { addComment, editComment, listComments, listHistory } from "./comments";
import { setNeedsInfo } from "./print-actions";
import { createPrint, deletePrint, getPrint, updatePrint } from "./prints";

beforeEach(async () => {
  await resetDb();
  await makeBoard();
});

const events = (printId: string) => db.select().from(printEvents).where(eq(printEvents.printId, printId));

describe("addComment", () => {
  it("stores the comment and records a commented event", async () => {
    const dad = await makeUser("member", {}, "dad");
    const matt = await makeUser("admin", {}, "matt");
    const p = await createPrint(dad, validInput());
    const c = await addComment(matt, p.id, "  Which side is the hole on?  ");
    expect(c).toMatchObject({ printId: p.id, authorId: matt.id, authorName: "matt", body: "Which side is the hole on?", editedAt: null });
    const ev = (await events(p.id)).filter((e) => e.type === "commented");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ actorId: matt.id, meta: { commentId: c.id } });
  });

  it("is NotFound for a print the commenter cannot see", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await expect(addComment(sis, p.id, "hi")).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(comments)).toHaveLength(0);
  });

  it("is Forbidden without canComment", async () => {
    const dad = await makeUser("member", { canComment: false });
    const p = await createPrint(dad, validInput());
    await expect(addComment(dad, p.id, "hi")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects empty and over-long bodies", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await expect(addComment(dad, p.id, "   ")).rejects.toBeInstanceOf(ValidationError);
    await expect(addComment(dad, p.id, "x".repeat(2001))).rejects.toBeInstanceOf(ValidationError);
  });

  it("notifies the other side (admin comment -> requester, member comment -> admin)", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    await addComment(matt, p.id, "question");
    await addComment(dad, p.id, "answer");
    await settleDeliveries();
    const { listNotifications } = await import("./notifications");
    expect((await listNotifications(dad, {})).map((n) => n.type)).toEqual(["commented"]);
    expect((await listNotifications(matt, {})).map((n) => n.type).sort()).toEqual(["commented", "created"]);
  });

  it("a requester's reply clears needs-info and records needs_info_cleared instead of commented", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    await setNeedsInfo(matt, p.id, "Which side?");
    await addComment(dad, p.id, "The left side");
    const after = await getPrint(dad, p.id);
    expect(after).toMatchObject({ needsInfo: false, needsInfoNote: null });
    const types = (await events(p.id)).map((e) => e.type);
    expect(types).toContain("needs_info_cleared");
    expect(types).not.toContain("commented");
    expect(await listComments(dad, p.id)).toHaveLength(1);
  });

  it("an admin comment does not clear needs-info", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    await setNeedsInfo(matt, p.id, "Which side?");
    await addComment(matt, p.id, "ping");
    expect((await getPrint(matt, p.id)).needsInfo).toBe(true);
  });

  it("a requester comment on a print without needs-info is a plain commented event", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await addComment(dad, p.id, "note to self");
    expect((await events(p.id)).map((e) => e.type)).toContain("commented");
  });
});

describe("editComment", () => {
  it("lets the author change the body and stamps editedAt", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const c = await addComment(dad, p.id, "first");
    const edited = await editComment(dad, c.id, "second");
    expect(edited.body).toBe("second");
    expect(edited.editedAt).not.toBeNull();
  });

  it("is Forbidden for a non-author, even an admin", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    const c = await addComment(dad, p.id, "mine");
    await expect(editComment(matt, c.id, "hacked")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("is NotFound for a comment on a print the editor cannot see, and for unknown ids", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const c = await addComment(dad, p.id, "mine");
    await expect(editComment(sis, c.id, "x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(editComment(dad, "not-a-uuid", "x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(editComment(dad, "00000000-0000-0000-0000-000000000000", "x")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("listComments", () => {
  it("returns oldest first with author names, and hides them from strangers", async () => {
    const dad = await makeUser("member", {}, "dad");
    const matt = await makeUser("admin", {}, "matt");
    const sis = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await addComment(matt, p.id, "one");
    await addComment(dad, p.id, "two");
    const list = await listComments(dad, p.id);
    expect(list.map((c) => [c.authorName, c.body])).toEqual([
      ["matt", "one"],
      ["dad", "two"],
    ]);
    await expect(listComments(sis, p.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("listHistory", () => {
  it("lists events newest first with actor name, diff and a summary", async () => {
    const dad = await makeUser("member", {}, "dad");
    const p = await createPrint(dad, validInput({ color: "black" }));
    await updatePrint(dad, p.id, validInput({ color: "red" }));
    const h = await listHistory(dad, p.id);
    expect(h.map((e) => e.type)).toEqual(["updated", "created"]);
    expect(h[0]).toMatchObject({ actorName: "dad", diff: [{ field: "color", from: "black", to: "red" }] });
    expect(h[0].summary).toContain("edited");
  });

  it("is NotFound for strangers", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await expect(listHistory(sis, p.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("shows a system actor as null", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await db.insert(printEvents).values({ printId: p.id, actorId: null, type: "archived", meta: { auto: true } });
    const h = await listHistory(dad, p.id);
    expect(h[0]).toMatchObject({ type: "archived", actorName: null });
  });

  it("keeps a soft-deleted print's history readable by admins only", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    await deletePrint(dad, p.id);
    expect((await listHistory(matt, p.id)).map((e) => e.type)).toEqual(["deleted", "created"]);
    await expect(listHistory(dad, p.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
