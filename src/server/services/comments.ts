import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { type DiffEntry, comments, printEvents, prints, user } from "@/db/schema";
import { UUID_RE } from "@/lib/uuid";
import { type Actor, ForbiddenError, NotFoundError, ValidationError, can } from "@/server/authz";
import { describeEvent } from "@/server/notify/describe";
import { recordEvent, transact } from "./events";
import { assertPublished, loadVisible } from "./print-internals";

const MAX_COMMENT = 2000;

export type CommentDTO = {
  id: string;
  printId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
};

export type HistoryItemDTO = {
  id: string;
  type: string;
  /** null = system action */
  actorName: string | null;
  createdAt: string;
  diff: DiffEntry[];
  meta: Record<string, unknown>;
  summary: string;
};

function cleanBody(body: string): string {
  const text = body.trim();
  if (!text) throw new ValidationError("Write something first");
  if (text.length > MAX_COMMENT) throw new ValidationError(`Comments are limited to ${MAX_COMMENT} characters`);
  return text;
}

const toDTO = (c: typeof comments.$inferSelect, authorName: string): CommentDTO => ({
  id: c.id,
  printId: c.printId,
  authorId: c.authorId,
  authorName,
  body: c.body,
  createdAt: c.createdAt.toISOString(),
  editedAt: c.editedAt?.toISOString() ?? null,
});

/**
 * Adds a comment. When the requester answers a needs-info question, the reply clears the flag
 * and is recorded as a single needs_info_cleared event (so admins get one notification, not two).
 */
export async function addComment(actor: Actor, printId: string, body: string): Promise<CommentDTO> {
  return transact(async (tx) => {
    const print = await loadVisible(tx, actor, printId);
    if (!can(actor, "comment", print)) throw new ForbiddenError();
    assertPublished(print);
    const text = cleanBody(body);

    const [row] = await tx.insert(comments).values({ printId, authorId: actor.id, body: text }).returning();
    const [author] = await tx.select({ name: user.name }).from(user).where(eq(user.id, actor.id));

    if (print.needsInfo && actor.id === print.requesterId) {
      await tx.update(prints).set({ needsInfo: false, needsInfoNote: null }).where(eq(prints.id, printId));
      await recordEvent(tx, { printId, actorId: actor.id, type: "needs_info_cleared", meta: { commentId: row.id } });
    } else {
      await recordEvent(tx, { printId, actorId: actor.id, type: "commented", meta: { commentId: row.id } });
    }
    return toDTO(row, author?.name ?? "");
  });
}

/** Only the author may edit. No history event: edits are not worth a notification. */
export async function editComment(actor: Actor, commentId: string, body: string): Promise<CommentDTO> {
  if (!UUID_RE.test(commentId)) throw new NotFoundError();
  const [existing] = await db.select().from(comments).where(eq(comments.id, commentId));
  if (!existing) throw new NotFoundError();
  await loadVisible(db, actor, existing.printId);
  if (existing.authorId !== actor.id) throw new ForbiddenError();
  const text = cleanBody(body);
  const [row] = await db
    .update(comments)
    .set({ body: text, editedAt: new Date() })
    .where(eq(comments.id, commentId))
    .returning();
  const [author] = await db.select({ name: user.name }).from(user).where(eq(user.id, row.authorId));
  return toDTO(row, author?.name ?? "");
}

export async function listComments(actor: Actor, printId: string): Promise<CommentDTO[]> {
  await loadVisible(db, actor, printId);
  const rows = await db
    .select({ c: comments, name: user.name })
    .from(comments)
    .innerJoin(user, eq(user.id, comments.authorId))
    .where(eq(comments.printId, printId))
    .orderBy(asc(comments.createdAt), asc(comments.id));
  return rows.map((r) => toDTO(r.c, r.name));
}

/** Newest first. Admins may also read the history of a soft-deleted print. */
export async function listHistory(actor: Actor, printId: string): Promise<HistoryItemDTO[]> {
  let title: string;
  if (actor.role === "admin") {
    if (!UUID_RE.test(printId)) throw new NotFoundError();
    const [p] = await db.select({ title: prints.title }).from(prints).where(eq(prints.id, printId));
    if (!p) throw new NotFoundError();
    title = p.title;
  } else {
    title = (await loadVisible(db, actor, printId)).title;
  }

  const rows = await db
    .select({ e: printEvents, actorName: user.name })
    .from(printEvents)
    .leftJoin(user, eq(user.id, printEvents.actorId))
    .where(and(eq(printEvents.printId, printId)))
    .orderBy(desc(printEvents.createdAt), desc(printEvents.id));

  return rows.map(({ e, actorName }) => ({
    id: e.id,
    type: e.type,
    actorName,
    createdAt: e.createdAt.toISOString(),
    diff: e.diff,
    meta: e.meta,
    summary: describeEvent({ type: e.type, actorName, title, diff: e.diff, meta: e.meta }),
  }));
}
