import { and, eq, inArray } from "drizzle-orm";
import type { Db, Tx } from "@/db";
import { boardColumns, user } from "@/db/schema";
import type { PrintEventRow } from "@/server/services/events";

/** Event types admins hear about (spec: new print, edit, comment, delete, needs-info answered). */
const ADMIN_EVENTS = new Set(["created", "updated", "commented", "deleted", "needs_info_cleared"]);

/**
 * Who should be told about an event. Never the actor; never banned users; per-user toggles
 * (user.notifyPrefs[eventType] === false) suppress. Other members are never recipients.
 */
export async function recipientsFor(
  conn: Db | Tx,
  event: PrintEventRow,
  print: { requesterId: string },
): Promise<string[]> {
  const ids = new Set<string>();

  if (ADMIN_EVENTS.has(event.type)) {
    const admins = await conn
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.role, "admin"), eq(user.banned, false)));
    for (const a of admins) ids.add(a.id);
  }

  let tellRequester = event.type === "commented" || event.type === "needs_info_set";
  if (event.type === "moved") {
    const toColumnId = event.meta.toColumnId;
    if (typeof toColumnId === "string") {
      const [col] = await conn.select().from(boardColumns).where(eq(boardColumns.id, toColumnId));
      tellRequester = Boolean(col?.notifyRequester);
    }
  }
  if (tellRequester) ids.add(print.requesterId);

  if (event.actorId) ids.delete(event.actorId);
  if (ids.size === 0) return [];

  const rows = await conn
    .select({ id: user.id, banned: user.banned, prefs: user.notifyPrefs })
    .from(user)
    .where(inArray(user.id, [...ids]));
  return rows
    .filter((r) => !r.banned && r.prefs[event.type] !== false)
    .map((r) => r.id)
    .sort();
}
