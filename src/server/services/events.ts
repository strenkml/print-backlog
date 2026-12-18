import { type DiffEntry, printEvents } from "@/db/schema";
import type { Tx } from "@/db";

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

/** Runs inside the mutation's transaction after the event row exists. Task 7 attaches notification fan-out here. */
async function afterRecord(tx: Tx, event: PrintEventRow): Promise<void> {
  void tx;
  void event;
}

/** Writes one history row. Must be called inside the same transaction as the change it records. */
export async function recordEvent(tx: Tx, e: RecordEventInput): Promise<{ id: string }> {
  const [row] = await tx
    .insert(printEvents)
    .values({ printId: e.printId, actorId: e.actorId, type: e.type, diff: e.diff ?? [], meta: e.meta ?? {} })
    .returning();
  await afterRecord(tx, row);
  return { id: row.id };
}
