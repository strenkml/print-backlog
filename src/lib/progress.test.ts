import { describe, expect, it } from "vitest";
import { cardProgress, printProgress } from "./progress";

describe("printProgress", () => {
  it("uses quantity when there are no rows", () => {
    expect(printProgress({ quantity: 5, tableRows: [] })).toEqual({ total: 5, printed: 0 });
  });
  it("uses the sum of row qty and printed counts when rows exist, ignoring quantity", () => {
    const rows = [
      { qty: 3, printedCount: 2 },
      { qty: 2, printedCount: 0 },
    ];
    expect(printProgress({ quantity: 5, tableRows: rows })).toEqual({ total: 5, printed: 2 });
    expect(printProgress({ quantity: 99, tableRows: rows })).toEqual({ total: 5, printed: 2 });
  });
});

describe("cardProgress", () => {
  it("mirrors printProgress using the board's row sums", () => {
    expect(cardProgress({ quantity: 4, rowQty: 0, rowPrinted: 0 })).toEqual({ total: 4, printed: 0 });
    expect(cardProgress({ quantity: 4, rowQty: 5, rowPrinted: 3 })).toEqual({ total: 5, printed: 3 });
  });
});
