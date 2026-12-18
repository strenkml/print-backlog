import { describe, expect, it } from "vitest";
import { printInputSchema } from "./schemas/print";
import { detailToInput, emptyPrintInput } from "./print-form-values";
import type { PrintDetail } from "@/server/services/types";

describe("emptyPrintInput", () => {
  it("is valid once a title is added, defaulting to no material preference", () => {
    const v = emptyPrintInput();
    expect(v).toMatchObject({ material: "any", quantity: 1, priority: "normal", tableRows: [] });
    expect(printInputSchema.safeParse({ ...v, title: "x" }).success).toBe(true);
  });
});

describe("detailToInput", () => {
  const detail = {
    id: "p1",
    title: "Hook",
    description: null,
    sourceUrl: null,
    onshapeLocation: "Doc > Studio",
    material: "petg",
    materialOther: null,
    color: "red",
    colorAnyOk: true,
    quantity: 2,
    priority: "high",
    needBy: "2026-12-25",
    printerId: null,
    estMinutes: 90,
    estGrams: null,
    tableColumns: [{ key: "length", label: "Length" }],
    tableRows: [{ id: "r1", values: { length: 40 }, qty: 3, printedCount: 1 }],
    labelIds: ["l1"],
  } as unknown as PrintDetail;

  it("turns nulls into form-safe empty strings and keeps row ids", () => {
    const v = detailToInput(detail);
    expect(v).toMatchObject({
      title: "Hook",
      description: "",
      sourceUrl: "",
      onshapeLocation: "Doc > Studio",
      color: "red",
      needBy: "2026-12-25",
      printerId: null,
      estMinutes: 90,
      estGrams: null,
      labelIds: ["l1"],
    });
    expect(v.tableRows[0]).toMatchObject({ id: "r1", qty: 3, printedCount: 1 });
  });
});
