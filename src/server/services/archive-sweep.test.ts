import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSweeper, sweepGapFromEnv, startArchiveSweep } from "./archive-sweep";

afterEach(() => vi.useRealTimers());

describe("createSweeper", () => {
  it("runs the sweep and returns its count", async () => {
    const sweep = vi.fn(async () => 3);
    expect(await createSweeper({ sweep, minGapMs: 1000, now: () => 0 })()).toBe(3);
  });

  it("skips a call that comes within minGapMs of the last run", async () => {
    const sweep = vi.fn(async () => 1);
    let t = 10_000;
    const run = createSweeper({ sweep, minGapMs: 60_000, now: () => t });
    await run();
    t += 59_999;
    expect(await run()).toBe(0);
    t += 1;
    await run();
    expect(sweep).toHaveBeenCalledTimes(2);
  });

  it("swallows a failing sweep, logs it, returns 0 and tries again next time", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    const sweep = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce(2);
    let t = 0;
    const run = createSweeper({ sweep, minGapMs: 0, now: () => (t += 1) });
    expect(await run()).toBe(0);
    expect(warn).toHaveBeenCalled();
    expect(await run()).toBe(2);
    warn.mockRestore();
  });

  it("does not start a second sweep while one is still running", async () => {
    let release!: (n: number) => void;
    const sweep = vi.fn(() => new Promise<number>((r) => (release = r)));
    let t = 0;
    const run = createSweeper({ sweep, minGapMs: 0, now: () => (t += 1) });
    const first = run();
    expect(await run()).toBe(0);
    release(5);
    expect(await first).toBe(5);
    expect(sweep).toHaveBeenCalledTimes(1);
  });
});

describe("startArchiveSweep", () => {
  beforeEach(() => vi.useFakeTimers());

  it("sweeps once at start and then every interval, and stops when told", async () => {
    const sweep = vi.fn(async () => 0);
    const stop = startArchiveSweep({ sweep, intervalMs: 3_600_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(sweep).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3_600_000 * 2);
    expect(sweep).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(3_600_000 * 2);
    expect(sweep).toHaveBeenCalledTimes(3);
  });

  it("keeps ticking after a failed sweep", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const sweep = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(0);
    const stop = startArchiveSweep({ sweep, intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(2500);
    expect(sweep).toHaveBeenCalledTimes(3);
    stop();
    err.mockRestore();
  });

  it("clears its timer when stopped", () => {
    const stop = startArchiveSweep({ sweep: async () => 0, intervalMs: 1000 });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("sweepGapFromEnv", () => {
  it("defaults to one minute", () => {
    expect(sweepGapFromEnv(undefined)).toBe(60_000);
    expect(sweepGapFromEnv("")).toBe(60_000);
  });
  it("accepts zero and positive whole numbers of milliseconds", () => {
    expect(sweepGapFromEnv("0")).toBe(0);
    expect(sweepGapFromEnv("5000")).toBe(5000);
  });
  it("ignores junk and negatives", () => {
    expect(sweepGapFromEnv("abc")).toBe(60_000);
    expect(sweepGapFromEnv("-5")).toBe(60_000);
    expect(sweepGapFromEnv("1.5")).toBe(60_000);
  });
});
