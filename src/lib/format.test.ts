import { describe, expect, it } from "vitest";
import { formatBytes, formatDuration, formatEstimate, formatNeedBy, localDateString } from "./format";

describe("formatDuration", () => {
  it.each([
    [0, "0m"],
    [45, "45m"],
    [60, "1h"],
    [90, "1h 30m"],
    [1500, "25h"],
  ])("%i minutes -> %s", (m, out) => expect(formatDuration(m)).toBe(out));
});

describe("formatEstimate", () => {
  it("joins time and grams, skipping missing parts", () => {
    expect(formatEstimate(90, 40)).toBe("1h 30m · 40g");
    expect(formatEstimate(90, null)).toBe("1h 30m");
    expect(formatEstimate(null, 40)).toBe("40g");
    expect(formatEstimate(null, null)).toBeNull();
  });
});

describe("formatNeedBy", () => {
  it("renders a date-only string without timezone drift", () => {
    expect(formatNeedBy("2026-12-25")).toBe("Dec 25");
    expect(formatNeedBy("2026-01-01")).toBe("Jan 1");
  });
});

describe("localDateString", () => {
  it("formats the local calendar date as YYYY-MM-DD with zero padding", () => {
    expect(localDateString(new Date(2026, 11, 5, 23, 59))).toBe("2026-12-05");
    expect(localDateString(new Date(2026, 0, 31, 0, 1))).toBe("2026-01-31");
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [500, "500 B"],
    [2048, "2 KB"],
    [1536 * 1024, "1.5 MB"],
    [3 * 1024 ** 3, "3.0 GB"],
  ])("%i -> %s", (n, out) => expect(formatBytes(n)).toBe(out));
});
