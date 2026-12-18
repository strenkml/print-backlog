import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { labels, printers } from "@/db/schema";
import { makeUser } from "@/test/factories";
import { resetDb } from "@/test/db";
import { makeBoard } from "@/test/factories";
import { getFilterOptions, listColumns } from "./lookups";

beforeEach(async () => {
  await resetDb();
});

describe("getFilterOptions", () => {
  it("lists requesters for admins and canViewAll members only", async () => {
    const matt = await makeUser("admin", {}, "matt");
    const dad = await makeUser("member", {}, "dad");
    const watcher = await makeUser("member", { canViewAll: true }, "watcher");
    expect((await getFilterOptions(matt)).requesters.map((r) => r.name).sort()).toEqual(["dad", "matt", "watcher"]);
    expect((await getFilterOptions(watcher)).requesters).toHaveLength(3);
    expect((await getFilterOptions(dad)).requesters).toEqual([]);
  });

  it("returns active printers and all labels sorted by name", async () => {
    const dad = await makeUser("member");
    await db.insert(printers).values([
      { name: "MK4" },
      { name: "Old", active: false },
      { name: "A1" },
    ]);
    await db.insert(labels).values([{ name: "gift" }, { name: "car" }]);
    const o = await getFilterOptions(dad);
    expect(o.printers.map((p) => p.name)).toEqual(["A1", "MK4"]);
    expect(o.labels.map((l) => l.name)).toEqual(["car", "gift"]);
  });
});

describe("listColumns", () => {
  it("returns the board columns in order", async () => {
    await makeBoard();
    const cols = await listColumns();
    expect(cols.map((c) => c.name)).toEqual(["Backlog", "Ready", "Printing", "Done"]);
    expect(cols[3]).toMatchObject({ isDone: true });
  });
});
