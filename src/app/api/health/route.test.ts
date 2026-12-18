import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.resetModules());

describe("GET /api/health", () => {
  it("answers {ok:true} when the database responds", async () => {
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 503 without leaking the error when the database is down", async () => {
    vi.doMock("@/db", () => ({ db: { execute: async () => { throw new Error("password authentication failed for user secret"); } } }));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(text).not.toContain("secret");
    expect(JSON.parse(text)).toEqual({ ok: false });
    err.mockRestore();
    vi.doUnmock("@/db");
  });
});
