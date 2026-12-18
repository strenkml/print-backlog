import { bus } from "./bus";
import { sendNtfy } from "./ntfy";
import type { Delivery } from "./types";

const inflight = new Set<Promise<void>>();

/** Fire-and-forget: live push to the bus first, then ntfy. Never throws, never awaited by callers. */
export function dispatch(deliveries: Delivery[]): void {
  for (const d of deliveries) {
    const p: Promise<void> = (async () => {
      try {
        bus.emit(d.userId, d.dto);
      } catch (e) {
        console.warn("bus emit failed", e);
      }
      await sendNtfy(d.userId, d.ntfy);
    })().finally(() => inflight.delete(p));
    inflight.add(p);
  }
}

/** Resolves once every dispatched delivery has finished. For tests and graceful shutdown. */
export async function settleDeliveries(): Promise<void> {
  while (inflight.size > 0) await Promise.allSettled([...inflight]);
}
