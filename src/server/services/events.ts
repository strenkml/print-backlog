import { type DiffEntry, printEvents } from "@/db/schema";
import { db, type Tx } from "@/db";
import { dispatch } from "@/server/notify/deliver";
import { fanout } from "@/server/notify/fanout";
import type { Delivery } from "@/server/notify/types";

export type PrintEventType = (typeof printEvents.$inferInsert)["type"];
export type PrintEventRow = typeof printEvents.$inferSelect;

export type RecordEventInput = {
  printId: string;
  /** null = system action */
  actorId: string | null;
  type: PrintEventType;
  diff?: DiffEntry[];
  meta?: Record<string, unknown>;
};

const pendingByTx = new WeakMap<object, Delivery[]>();

/**
 * Every mutating service runs inside transact(). Notification rows are written in the same
 * transaction; the live push and ntfy are sent after it commits, and are never awaited.
 */
export async function transact<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const pending: Delivery[] = [];
  const result = await db.transaction(async (tx) => {
    pendingByTx.set(tx, pending);
    return fn(tx);
  });
  if (pending.length > 0) dispatch(pending);
  return result;
}

/** Writes one history row and its notification rows. Must run inside transact(). */
export async function recordEvent(tx: Tx, e: RecordEventInput): Promise<{ id: string }> {
  const pending = pendingByTx.get(tx);
  if (!pending) throw new Error("recordEvent must be called inside transact()");
  const [row] = await tx
    .insert(printEvents)
    .values({ printId: e.printId, actorId: e.actorId, type: e.type, diff: e.diff ?? [], meta: e.meta ?? {} })
    .returning();
  const { deliveries } = await fanout(tx, row);
  pending.push(...deliveries);
  return { id: row.id };
}
