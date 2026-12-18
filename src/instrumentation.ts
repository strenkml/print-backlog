/** Runs once when the server starts. Registers the hourly archive sweep (Node runtime only). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as { __printBacklogSweepStop?: () => void };
  g.__printBacklogSweepStop?.(); // hot reload in dev would otherwise stack timers
  const { startArchiveSweep } = await import("@/server/services/archive-sweep");
  g.__printBacklogSweepStop = startArchiveSweep();
}
