import type { DiffEntry, TableColumnDef } from "@/db/schema";

export type { DiffEntry };

export type TableRowSnapshot = {
  id: string;
  values: Record<string, unknown>;
  qty: number;
  printedCount: number;
};

export type PrintSnapshot = {
  title: string;
  description: string | null;
  sourceUrl: string | null;
  onshapeLocation: string | null;
  material: string;
  materialOther: string | null;
  color: string | null;
  colorAnyOk: boolean;
  quantity: number;
  priority: string;
  needBy: string | Date | null;
  printerId: string | null;
  estMinutes: number | null;
  estGrams: number | null;
  tableColumns: TableColumnDef[];
  labels: string[];
  tableRows: TableRowSnapshot[];
};

const SCALAR_FIELDS = [
  "title",
  "description",
  "sourceUrl",
  "onshapeLocation",
  "material",
  "materialOther",
  "color",
  "colorAnyOk",
  "quantity",
  "priority",
  "needBy",
  "printerId",
  "estMinutes",
  "estGrams",
] as const satisfies readonly (keyof PrintSnapshot)[];

/** Stable JSON: sorted object keys, dates as ISO strings. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v instanceof Date) return v.toISOString();
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)));
    }
    return v;
  });
}

const same = (a: unknown, b: unknown) => canonical(a ?? null) === canonical(b ?? null);

/** Field-level changes between two print snapshots, in a stable order. */
export function diffPrint(before: PrintSnapshot, after: PrintSnapshot): DiffEntry[] {
  const out: DiffEntry[] = [];

  for (const f of SCALAR_FIELDS) {
    if (!same(before[f], after[f])) out.push({ field: f, from: before[f], to: after[f] });
  }

  const bl = [...before.labels].sort();
  const al = [...after.labels].sort();
  if (!same(bl, al)) out.push({ field: "labels", from: bl, to: al });

  if (!same(before.tableColumns, after.tableColumns)) {
    out.push({ field: "table.columns", from: before.tableColumns, to: after.tableColumns });
  }

  const beforeRows = new Map(before.tableRows.map((r) => [r.id, r]));
  const afterRows = new Map(after.tableRows.map((r) => [r.id, r]));
  for (const [id, row] of afterRows) {
    const old = beforeRows.get(id);
    if (!old) out.push({ field: `table.row:${id}`, from: null, to: row });
    else if (!same(rowCore(old), rowCore(row))) out.push({ field: `table.row:${id}`, from: old, to: row });
  }
  for (const [id, row] of beforeRows) {
    if (!afterRows.has(id)) out.push({ field: `table.row:${id}`, from: row, to: null });
  }

  return out;
}

function rowCore(r: TableRowSnapshot) {
  return { values: r.values, qty: r.qty, printedCount: r.printedCount };
}
