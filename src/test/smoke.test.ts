import { describe, expect, it } from "vitest";
import postgres from "postgres";
import { resetDb } from "./db";

describe("test database", () => {
  it("answers select 1", async () => {
    const sql = postgres(process.env.DATABASE_URL_TEST!);
    const rows = await sql`select 1 as one`;
    await sql.end();
    expect(rows[0].one).toBe(1);
  });

  it("resetDb resolves on an empty schema", async () => {
    await expect(resetDb()).resolves.toBeUndefined();
  });
});
