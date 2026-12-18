import { bus } from "./bus";

/** SSE body for one signed-in user: only that user's notifications, 25 s heartbeat. */
export function createEventStream(
  userId: string,
  signal: AbortSignal,
  heartbeatMs = 25_000,
): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let off: (() => void) | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    off?.();
    off = undefined;
    if (timer) clearInterval(timer);
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(enc.encode("retry: 5000\n\n"));
      off = bus.subscribe(userId, (dto) => controller.enqueue(enc.encode(`data: ${JSON.stringify(dto)}\n\n`)));
      timer = setInterval(() => controller.enqueue(enc.encode(": ping\n\n")), heartbeatMs);
      const close = () => {
        stop();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      if (signal.aborted) close();
      else signal.addEventListener("abort", close, { once: true });
    },
    cancel: stop,
  });
}
