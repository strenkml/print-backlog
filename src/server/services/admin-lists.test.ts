import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { printLabels, prints } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/authz";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import { createLabel, deleteLabel, listLabels, listPrinters, createPrinter, setPrinterActive } from "./admin-lists";
import { createPrint } from "./prints";

beforeEach(async () => {
  await resetDb();
  await makeBoard();
});

describe("printers", () => {
  it("admin creates and deactivates; members are Forbidden", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    await expect(createPrinter(dad, { name: "MK4" })).rejects.toBeInstanceOf(ForbiddenError);
    const p = await createPrinter(matt, { name: " MK4 " });
    expect(p).toMatchObject({ name: "MK4", active: true });
    await expect(setPrinterActive(dad, p.id, false)).rejects.toBeInstanceOf(ForbiddenError);
    await setPrinterActive(matt, p.id, false);
    expect((await listPrinters(matt)).find((x) => x.id === p.id)?.active).toBe(false);
    await expect(listPrinters(dad)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("validates the name and 404s for an unknown printer", async () => {
    const matt = await makeUser("admin");
    await expect(createPrinter(matt, { name: "" })).rejects.toBeInstanceOf(ValidationError);
    await expect(setPrinterActive(matt, "00000000-0000-0000-0000-000000000000", true)).rejects.toBeInstanceOf(NotFoundError);
    await expect(setPrinterActive(matt, "bad", true)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("labels", () => {
  it("admin creates with a colour; members are Forbidden", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    await expect(createLabel(dad, { name: "gift", color: "#ff0000" })).rejects.toBeInstanceOf(ForbiddenError);
    const l = await createLabel(matt, { name: " gift ", color: "#FF0000" });
    expect(l).toMatchObject({ name: "gift", color: "#ff0000" });
    expect((await listLabels(matt)).map((x) => x.name)).toEqual(["gift"]);
  });

  it("rejects a duplicate name and a bad colour", async () => {
    const matt = await makeUser("admin");
    await createLabel(matt, { name: "gift", color: "#ff0000" });
    await expect(createLabel(matt, { name: "gift", color: "#00ff00" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createLabel(matt, { name: "x", color: "red" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createLabel(matt, { name: "x", color: "url(javascript:1)" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("deleting a label removes it from prints but keeps the prints", async () => {
    const matt = await makeUser("admin");
    const l = await createLabel(matt, { name: "gift", color: "#ff0000" });
    const p = await createPrint(matt, validInput({ labelIds: [l.id] }));
    await deleteLabel(matt, l.id);
    expect(await db.select().from(printLabels)).toHaveLength(0);
    expect(await db.select().from(prints).where(eq(prints.id, p.id))).toHaveLength(1);
  });

  it("deleteLabel is admin-only and 404s for unknown ids", async () => {
    const matt = await makeUser("admin");
    const dad = await makeUser("member");
    const l = await createLabel(matt, { name: "gift", color: "#ff0000" });
    await expect(deleteLabel(dad, l.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteLabel(matt, "00000000-0000-0000-0000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
  });
});
