import { eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db";
import { notifications, prints, user } from "@/db/schema";
import type { PrintEventRow } from "@/server/services/events";
import { ntfyPriorityFor } from "@/lib/notify-events";
import { describeEvent } from "./describe";
import { recipientsFor } from "./recipients";
import type { Delivery, NotificationDTO } from "./types";

const TAGS: Record<string, string[]> = {
  created: ["new"],
  updated: ["pencil2"],
  moved: ["arrow_right"],
  commented: ["speech_balloon"],
  needs_info_set: ["question"],
  needs_info_cleared: ["white_check_mark"],
  deleted: ["wastebasket"],
};

/**
 * Inside the mutation's transaction: writes one notifications row per recipient and returns the
 * per-recipient deliveries (bus + ntfy) to send once the transaction has committed.
 */
export async function fanout(
  tx: Tx,
  event: PrintEventRow,
): Promise<{ notificationIds: string[]; deliveries: Delivery[] }> {
  const [print] = await tx
    .select({ id: prints.id, title: prints.title, requesterId: prints.requesterId, priority: prints.priority })
    .from(prints)
    .where(eq(prints.id, event.printId));
  if (!print) return { notificationIds: [], deliveries: [] };

  const recipients = await recipientsFor(tx, event, print);
  if (recipients.length === 0) return { notificationIds: [], deliveries: [] };

  let actorName: string | null = null;
  if (event.actorId) {
    const [a] = await tx.select({ name: user.name }).from(user).where(eq(user.id, event.actorId));
    actorName = a?.name ?? null;
  }
  const summary = describeEvent({
    type: event.type,
    actorName,
    title: print.title,
    diff: event.diff,
    meta: event.meta,
  });

  const rows = await tx
    .insert(notifications)
    .values(recipients.map((recipientId) => ({ recipientId, eventId: event.id })))
    .returning();

  const click = `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")}/prints/${print.id}`;
  const overrideRows = await tx
    .select({ id: user.id, overrides: user.ntfyPriorities })
    .from(user)
    .where(inArray(user.id, recipients));
  const overridesById = new Map(overrideRows.map((r) => [r.id, r.overrides]));
  const deliveries = rows.map<Delivery>((r) => {
    const dto: NotificationDTO = {
      id: r.id,
      eventId: event.id,
      printId: print.id,
      printTitle: print.title,
      type: event.type,
      actorName,
      summary,
      createdAt: r.createdAt.toISOString(),
      readAt: null,
    };
    return {
      userId: r.recipientId,
      dto,
      ntfy: { title: "Print Backlog", body: summary, click, priority: ntfyPriorityFor(event.type, print, overridesById.get(r.recipientId)), tags: TAGS[event.type] },
    };
  });
  return { notificationIds: rows.map((r) => r.id), deliveries };
}
