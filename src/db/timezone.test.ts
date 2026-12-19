import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/db";

it("runs the app's connection in UTC so now() defaults match the UTC the app reads back", async () => {
  const rows = await db.execute<{ TimeZone: string }>(sql`show timezone`);
  expect(rows[0].TimeZone).toMatch(/^(Etc\/)?UTC$/);
});
