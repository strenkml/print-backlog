import { describe, expect, it } from "vitest";
import { describeDiffEntry } from "./diff-format";

const ctx = {
  columns: [
    { key: "length", label: "Length", unit: "mm" },
    { key: "width", label: "Width", unit: "mm" },
  ],
  printers: { p1: "MK4" },
  labels: { l1: "gift", l2: "car" },
};

describe("describeDiffEntry", () => {
  it("renders a plain field change", () => {
    expect(describeDiffEntry({ field: "color", from: "black", to: "red" }, ctx)).toBe("Color: black → red");
  });
  it("shows (none) for empty values", () => {
    expect(describeDiffEntry({ field: "description", from: null, to: "for the garage" }, ctx)).toBe(
      "Description: (none) → for the garage",
    );
    expect(describeDiffEntry({ field: "color", from: "red", to: "" }, ctx)).toBe("Color: red → (none)");
  });
  it("uses friendly material, priority and yes/no values", () => {
    expect(describeDiffEntry({ field: "material", from: "pla", to: "petg" }, ctx)).toBe("Material: PLA → PETG");
    expect(describeDiffEntry({ field: "priority", from: "normal", to: "urgent" }, ctx)).toBe("Priority: Normal → Urgent");
    expect(describeDiffEntry({ field: "colorAnyOk", from: false, to: true }, ctx)).toBe("Any color is fine: no → yes");
  });
  it("formats estimates and dates", () => {
    expect(describeDiffEntry({ field: "estMinutes", from: null, to: 90 }, ctx)).toBe("Estimated time: (none) → 1h 30m");
    expect(describeDiffEntry({ field: "estGrams", from: 40, to: 55 }, ctx)).toBe("Estimated filament: 40g → 55g");
    expect(describeDiffEntry({ field: "needBy", from: null, to: "2026-12-25" }, ctx)).toBe("Need by: (none) → Dec 25");
  });
  it("resolves printer and label ids to names", () => {
    expect(describeDiffEntry({ field: "printerId", from: null, to: "p1" }, ctx)).toBe("Printer: (none) → MK4");
    expect(describeDiffEntry({ field: "labels", from: ["l1"], to: ["l1", "l2"] }, ctx)).toBe("Labels: gift → gift, car");
    expect(describeDiffEntry({ field: "labels", from: [], to: ["zzz"] }, ctx)).toBe("Labels: (none) → (removed label)");
  });
  it("renders moves between columns", () => {
    expect(describeDiffEntry({ field: "column", from: "Backlog", to: "Printing" }, ctx)).toBe("Moved: Backlog → Printing");
  });
  it("renders table column changes", () => {
    expect(
      describeDiffEntry(
        { field: "table.columns", from: ctx.columns, to: [ctx.columns[0]] },
        ctx,
      ),
    ).toBe("Table columns: Length, Width → Length");
  });
  it("renders added, removed and changed table rows", () => {
    const row = (qty: number, printed = 0, length = "40") => ({ id: "r1", values: { length, width: "20" }, qty, printedCount: printed });
    expect(describeDiffEntry({ field: "table.row:r1", from: null, to: row(3) }, ctx)).toBe(
      "Row added: Length 40 mm, Width 20 mm × 3",
    );
    expect(describeDiffEntry({ field: "table.row:r1", from: row(3), to: null }, ctx)).toBe(
      "Row removed: Length 40 mm, Width 20 mm × 3",
    );
    expect(describeDiffEntry({ field: "table.row:r1", from: row(3), to: row(4) }, ctx)).toBe(
      "Row changed (Length 40 mm, Width 20 mm): quantity 3 → 4",
    );
    expect(describeDiffEntry({ field: "table.row:r1", from: row(3, 0), to: row(3, 2) }, ctx)).toBe(
      "Row changed (Length 40 mm, Width 20 mm): printed 0 → 2",
    );
    expect(describeDiffEntry({ field: "table.row:r1", from: row(3, 0, "40"), to: row(3, 0, "45") }, ctx)).toBe(
      "Row changed (Length 40 mm, Width 20 mm): Length 40 → 45",
    );
  });
  it("falls back to the raw field name for unknown fields", () => {
    expect(describeDiffEntry({ field: "mystery", from: 1, to: 2 }, ctx)).toBe("mystery: 1 → 2");
  });
});
