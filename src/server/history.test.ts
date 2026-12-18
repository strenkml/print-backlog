import { describe, expect, it } from "vitest";
import { type PrintSnapshot, diffPrint } from "./history";

const snap = (over: Partial<PrintSnapshot> = {}): PrintSnapshot => ({
  title: "Bracket",
  description: null,
  sourceUrl: null,
  onshapeLocation: null,
  material: "pla",
  materialOther: null,
  color: "black",
  colorAnyOk: false,
  quantity: 1,
  priority: "normal",
  needBy: null,
  printerId: null,
  estMinutes: null,
  estGrams: null,
  tableColumns: [],
  labels: [],
  tableRows: [],
  ...over,
});

describe("diffPrint", () => {
  it("returns [] for identical snapshots", () => {
    expect(diffPrint(snap(), snap())).toEqual([]);
  });

  it("reports a changed scalar field", () => {
    expect(diffPrint(snap(), snap({ color: "red" }))).toEqual([
      { field: "color", from: "black", to: "red" },
    ]);
  });

  it("reports several changed fields", () => {
    const d = diffPrint(snap(), snap({ title: "Bracket v2", quantity: 3 }));
    expect(d).toEqual(
      expect.arrayContaining([
        { field: "title", from: "Bracket", to: "Bracket v2" },
        { field: "quantity", from: 1, to: 3 },
      ]),
    );
    expect(d).toHaveLength(2);
  });

  it("compares dates by value, not identity", () => {
    const a = snap({ needBy: new Date("2026-12-25T00:00:00Z") });
    const b = snap({ needBy: new Date("2026-12-25T00:00:00Z") });
    expect(diffPrint(a, b)).toEqual([]);
    const c = snap({ needBy: new Date("2026-12-26T00:00:00Z") });
    expect(diffPrint(a, c)).toHaveLength(1);
  });

  it("reports label add and remove as one sorted labels entry, ignoring order", () => {
    expect(diffPrint(snap({ labels: ["b", "a"] }), snap({ labels: ["a", "b"] }))).toEqual([]);
    expect(diffPrint(snap({ labels: ["a"] }), snap({ labels: ["a", "c"] }))).toEqual([
      { field: "labels", from: ["a"], to: ["a", "c"] },
    ]);
    expect(diffPrint(snap({ labels: ["a", "c"] }), snap({ labels: ["c"] }))).toEqual([
      { field: "labels", from: ["a", "c"], to: ["c"] },
    ]);
  });

  describe("table", () => {
    const row = (id: string, qty = 1, over: Record<string, unknown> = {}) => ({
      id,
      values: { length: 40, ...over },
      qty,
      printedCount: 0,
    });

    it("reports an added row with from null", () => {
      expect(diffPrint(snap(), snap({ tableRows: [row("r1", 3)] }))).toEqual([
        { field: "table.row:r1", from: null, to: row("r1", 3) },
      ]);
    });

    it("reports a removed row with to null", () => {
      expect(diffPrint(snap({ tableRows: [row("r1")] }), snap())).toEqual([
        { field: "table.row:r1", from: row("r1"), to: null },
      ]);
    });

    it("reports a changed row (qty 3 to 4)", () => {
      expect(
        diffPrint(snap({ tableRows: [row("r1", 3)] }), snap({ tableRows: [row("r1", 4)] })),
      ).toEqual([{ field: "table.row:r1", from: row("r1", 3), to: row("r1", 4) }]);
    });

    it("ignores unchanged rows and key order inside values", () => {
      const a = snap({ tableRows: [{ id: "r1", values: { a: 1, b: 2 }, qty: 1, printedCount: 0 }] });
      const b = snap({ tableRows: [{ id: "r1", values: { b: 2, a: 1 }, qty: 1, printedCount: 0 }] });
      expect(diffPrint(a, b)).toEqual([]);
    });

    it("reports a removed column as table.columns", () => {
      const cols = [
        { key: "length", label: "Length", unit: "mm" },
        { key: "width", label: "Width", unit: "mm" },
      ];
      expect(diffPrint(snap({ tableColumns: cols }), snap({ tableColumns: [cols[0]] }))).toEqual([
        { field: "table.columns", from: cols, to: [cols[0]] },
      ]);
    });
  });
});
