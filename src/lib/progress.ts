export type Progress = { total: number; printed: number };

/** With table rows, totals are the sum of row quantities; otherwise the print's quantity. */
export function printProgress(p: {
  quantity: number;
  tableRows: { qty: number; printedCount: number }[];
}): Progress {
  if (p.tableRows.length === 0) return { total: p.quantity, printed: 0 };
  return {
    total: p.tableRows.reduce((n, r) => n + r.qty, 0),
    printed: p.tableRows.reduce((n, r) => n + r.printedCount, 0),
  };
}

/** Same rule for board cards, which carry SQL row sums instead of the rows. */
export function cardProgress(c: { quantity: number; rowQty: number; rowPrinted: number }): Progress {
  return c.rowQty > 0 ? { total: c.rowQty, printed: c.rowPrinted } : { total: c.quantity, printed: 0 };
}
