import { sweepArchive } from "./print-actions";

type Sweep = () => Promise<number>;

/**
 * Wraps a sweep so it never throws, never overlaps itself, and runs at most once per minGapMs.
 * A skipped or failed call returns 0.
 */
export function createSweeper(opts: { sweep: Sweep; minGapMs: number; now?: () => number }): () => Promise<number> {
  const now = opts.now ?? Date.now;
  let last = Number.NEGATIVE_INFINITY;
  let running = false;
  return async () => {
    if (running || now() - last < opts.minGapMs) return 0;
    running = true;
    last = now();
    try {
      return await opts.sweep();
    } catch (e) {
      console.error("archive sweep failed", e);
      return 0;
    } finally {
      running = false;
    }
  };
}

/** Minimum gap between board-load sweeps. ARCHIVE_SWEEP_MIN_GAP_MS overrides it (the end-to-end tests set 0). */
export function sweepGapFromEnv(raw: string | undefined): number {
  return raw && /^\d+$/.test(raw) ? Number(raw) : 60_000;
}

/** Used on board load: at most one sweep a minute, failures never reach the page. */
export const sweepOnLoad = createSweeper({
  sweep: () => sweepArchive(),
  minGapMs: sweepGapFromEnv(process.env.ARCHIVE_SWEEP_MIN_GAP_MS),
});

/** Sweeps now and then every intervalMs. Returns a function that stops it. */
export function startArchiveSweep(opts: { sweep?: Sweep; intervalMs?: number } = {}): () => void {
  const run = createSweeper({ sweep: opts.sweep ?? (() => sweepArchive()), minGapMs: 0 });
  void run();
  const timer = setInterval(() => void run(), opts.intervalMs ?? 3_600_000);
  timer.unref?.();
  return () => clearInterval(timer);
}
