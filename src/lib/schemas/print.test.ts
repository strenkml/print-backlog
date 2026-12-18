import { describe, expect, it } from "vitest";
import { normalizePrintInput, printInputSchema } from "./print";

const valid = {
  title: "Bracket",
  material: "pla",
  colorAnyOk: false,
  quantity: 1,
  priority: "normal",
  labelIds: [],
  tableColumns: [],
  tableRows: [],
};
const parse = (over: Record<string, unknown> = {}) => printInputSchema.safeParse({ ...valid, ...over });

describe("printInputSchema", () => {
  it("accepts a minimal valid input", () => {
    expect(parse().success).toBe(true);
  });
  it("rejects empty and over-long titles", () => {
    expect(parse({ title: "" }).success).toBe(false);
    expect(parse({ title: "x".repeat(201) }).success).toBe(false);
  });
  it("rejects non-http source URLs but accepts empty", () => {
    expect(parse({ sourceUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(parse({ sourceUrl: "https://cad.onshape.com/documents/abc" }).success).toBe(true);
    expect(parse({ sourceUrl: "" }).success).toBe(true);
  });
  it("requires materialOther when material is other", () => {
    expect(parse({ material: "other" }).success).toBe(false);
    expect(parse({ material: "other", materialOther: "nylon" }).success).toBe(true);
  });
  it("rejects quantity outside 1..999", () => {
    expect(parse({ quantity: 0 }).success).toBe(false);
    expect(parse({ quantity: 1000 }).success).toBe(false);
    expect(parse({ quantity: 1.5 }).success).toBe(false);
  });
  it("rejects bad priority and material values", () => {
    expect(parse({ priority: "asap" }).success).toBe(false);
    expect(parse({ material: "nylon" }).success).toBe(false);
  });
  it("rejects a malformed need-by date", () => {
    expect(parse({ needBy: "12/25/2026" }).success).toBe(false);
    expect(parse({ needBy: "2026-12-25" }).success).toBe(true);
  });

  describe("table", () => {
    const cols = [
      { key: "length", label: "Length", unit: "mm" },
      { key: "width", label: "Width", unit: "mm" },
    ];
    it("accepts rows with qty and printedCount in range", () => {
      expect(
        parse({ tableColumns: cols, tableRows: [{ values: { length: 40, width: 20 }, qty: 3, printedCount: 3 }] })
          .success,
      ).toBe(true);
    });
    it("rejects printedCount above qty", () => {
      expect(parse({ tableColumns: cols, tableRows: [{ values: {}, qty: 2, printedCount: 3 }] }).success).toBe(false);
    });
    it("rejects qty 0 and negative printedCount", () => {
      expect(parse({ tableRows: [{ values: {}, qty: 0, printedCount: 0 }] }).success).toBe(false);
      expect(parse({ tableRows: [{ values: {}, qty: 1, printedCount: -1 }] }).success).toBe(false);
    });
    it("rejects duplicate column keys", () => {
      expect(parse({ tableColumns: [cols[0], { ...cols[0], label: "Again" }] }).success).toBe(false);
    });
    it("rejects more than 8 columns and more than 100 rows", () => {
      const many = Array.from({ length: 9 }, (_, i) => ({ key: `c${i}`, label: `C${i}` }));
      expect(parse({ tableColumns: many }).success).toBe(false);
      const rows = Array.from({ length: 101 }, () => ({ values: {}, qty: 1, printedCount: 0 }));
      expect(parse({ tableRows: rows }).success).toBe(false);
    });
  });
});

describe("normalizePrintInput", () => {
  it("turns empty optional strings into null", () => {
    const parsed = printInputSchema.parse({ ...valid, sourceUrl: "", description: "", color: "" });
    const n = normalizePrintInput(parsed);
    expect(n.sourceUrl).toBeNull();
    expect(n.description).toBeNull();
    expect(n.color).toBeNull();
  });
  it("drops row values whose column no longer exists", () => {
    const parsed = printInputSchema.parse({
      ...valid,
      tableColumns: [{ key: "length", label: "Length" }],
      tableRows: [{ values: { length: 40, width: 20 }, qty: 1, printedCount: 0 }],
    });
    expect(normalizePrintInput(parsed).tableRows[0].values).toEqual({ length: 40 });
  });
  it("clears materialOther when material is not other", () => {
    const parsed = printInputSchema.parse({ ...valid, material: "pla", materialOther: "leftover" });
    expect(normalizePrintInput(parsed).materialOther).toBeNull();
  });
});
