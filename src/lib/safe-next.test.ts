import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it.each([
    ["/", "/"],
    ["/prints/abc", "/prints/abc"],
    ["/prints/abc?x=1&y=2", "/prints/abc?x=1&y=2"],
    ["/archive#top", "/archive#top"],
    ["/%5Cevil.com", "/%5Cevil.com"],
  ])("keeps the local path %j", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    "//evil.com",
    "//evil.com/path",
    "/\\evil.com",
    "/\\/evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r/evil.com",
    "https://evil.com",
    "http://evil.com/x",
    "javascript:alert(1)",
    "data:text/html,hi",
    "evil.com",
    "prints/abc",
    "",
    "   ",
  ])("falls back to / for %j", (input) => {
    expect(safeNext(input)).toBe("/");
  });

  it("falls back to / for null and undefined", () => {
    expect(safeNext(null)).toBe("/");
    expect(safeNext(undefined)).toBe("/");
  });

  it("never returns something that leaves the site, whatever the input", () => {
    const evil = ["/\\evil.com", "/\t/evil.com", "//evil.com", "/\u0000/evil.com", "/ \\evil.com", "/\u2028/evil.com"];
    for (const e of evil) {
      const out = safeNext(e);
      expect(new URL(out, "http://app.test").origin).toBe("http://app.test");
    }
  });
});
