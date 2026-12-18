import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { UUID_RE } from "./print-internals";
import { notifications, printEvents, prints, user } from "@/db/schema";
import type { Actor } from "@/server/authz";
import { describeEvent } from "@/server/notify/describe";
import type { NotificationDTO } from "@/server/notify/types";

export async function listNotifications(
  actor: Actor,
  opts: { limit?: number; unreadOnly?: boolean },
): Promise<NotificationDTO[]> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 200);
  const rows = await db
    .select({ n: notifications, e: printEvents, title: prints.title, actorName: user.name })
    .from(notifications)
    .innerJoin(printEvents, eq(printEvents.id, notifications.eventId))
    .innerJoin(prints, eq(prints.id, printEvents.printId))
    .leftJoin(user, eq(user.id, printEvents.actorId))
    .where(and(eq(notifications.recipientId, actor.id), opts.unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit);

  return rows.map(({ n, e, title, actorName }) => ({
    id: n.id,
    eventId: e.id,
    printId: e.printId,
    printTitle: title,
    type: e.type,
    actorName,
    summary: describeEvent({ type: e.type, actorName, title, diff: e.diff, meta: e.meta }),
    createdAt: n.createdAt.toISOString(),
    readAt: n.readAt?.toISOString() ?? null,
  }));
}

export async function unreadCount(actor: Actor): Promise<number> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.recipientId, actor.id), isNull(notifications.readAt)));
  return n;
}

/** Marks the caller's own notifications read. Ids that belong to someone else are ignored. */
export async function markRead(actor: Actor, ids: string[] | "all"): Promise<void> {
  const valid = ids === "all" ? ids : ids.filter((id) => UUID_RE.test(id));
  if (valid !== "all" && valid.length === 0) return;
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.recipientId, actor.id),
        isNull(notifications.readAt),
        valid === "all" ? undefined : inArray(notifications.id, valid),
      ),
    );
}
