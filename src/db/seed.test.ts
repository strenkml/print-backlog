import { beforeEach, describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, boardColumns } from "@/db/schema";
import { seedBase } from "@/db/seed";
import { resetDb } from "@/test/db";

beforeEach(async () => {
  await resetDb();
});

describe("seedBase", () => {
  it("creates the four default columns and the settings row", async () => {
    await seedBase(db);
    const cols = await db.select().from(boardColumns).orderBy(asc(boardColumns.position));
    expect(cols.map((c) => c.name)).toEqual(["Backlog", "Ready", "Printing", "Done"]);
    expect(cols.map((c) => c.notifyRequester)).toEqual([false, false, true, true]);
    expect(cols.map((c) => c.isDone)).toEqual([false, false, false, true]);
    const settings = await db.select().from(appSettings);
    expect(settings).toHaveLength(1);
    expect(settings[0].archiveAfterDays).toBe(14);
  });

  it("is idempotent", async () => {
    await seedBase(db);
    await seedBase(db);
    expect(await db.select().from(boardColumns)).toHaveLength(4);
    expect(await db.select().from(appSettings)).toHaveLength(1);
  });
});
