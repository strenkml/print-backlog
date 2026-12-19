import type { DiffEntry, TableColumnDef } from "@/db/schema";
import { formatDuration, formatNeedBy } from "./format";
import { MATERIALS } from "./materials";
import type { Material } from "@/server/services/types";

export type DiffContext = {
  /** The print's current table columns, for naming row values. */
  columns: TableColumnDef[];
  printers: Record<string, string>;
  labels: Record<string, string>;
};

const LABELS: Record<string, string> = {
  title: "Title",
  description: "Description",
  sourceUrl: "Link",
  onshapeLocation: "Onshape location",
  material: "Material",
  materialOther: "Other material",
  color: "Color",
  colorAnyOk: "Any color is fine",
  quantity: "Quantity",
  priority: "Priority",
  needBy: "Need by",
  owner: "Owner",
  printerId: "Printer",
  estMinutes: "Estimated time",
  estGrams: "Estimated filament",
  labels: "Labels",
};

const NONE = "(none)";
const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function formatValue(field: string, v: unknown, ctx: DiffContext): string {
  if (isEmpty(v)) return NONE;
  switch (field) {
    case "material":
      return MATERIALS[v as Material]?.label ?? String(v);
    case "priority":
      return cap(String(v));
    case "colorAnyOk":
      return v ? "yes" : "no";
    case "estMinutes":
      return formatDuration(Number(v));
    case "estGrams":
      return `${v}g`;
    case "needBy":
      return formatNeedBy(String(v));
    case "printerId":
      return ctx.printers[String(v)] ?? "(removed printer)";
    case "labels":
      return (v as string[]).map((id) => ctx.labels[id] ?? "(removed label)").join(", ");
    default:
      return String(v);
  }
}

type Row = { values: Record<string, unknown>; qty: number; printedCount: number };

function rowValues(row: Row, columns: TableColumnDef[]): string {
  return columns
    .filter((c) => !isEmpty(row.values[c.key]))
    .map((c) => `${c.label} ${row.values[c.key]}${c.unit ? ` ${c.unit}` : ""}`)
    .join(", ");
}

function rowSummary(row: Row, columns: TableColumnDef[]): string {
  const v = rowValues(row, columns);
  return v ? `${v} × ${row.qty}` : `× ${row.qty}`;
}

/** One human-readable line for a history diff entry. */
export function describeDiffEntry(e: DiffEntry, ctx: DiffContext): string {
  if (e.field === "column") return `Moved: ${String(e.from)} → ${String(e.to)}`;

  if (e.field === "table.columns") {
    const names = (v: unknown) => ((v as TableColumnDef[]) ?? []).map((c) => c.label).join(", ") || NONE;
    return `Table columns: ${names(e.from)} → ${names(e.to)}`;
  }

  if (e.field.startsWith("table.row:")) {
    const from = e.from as Row | null;
    const to = e.to as Row | null;
    if (!from && to) return `Row added: ${rowSummary(to, ctx.columns)}`;
    if (from && !to) return `Row removed: ${rowSummary(from, ctx.columns)}`;
    if (from && to) {
      const parts: string[] = [];
      if (from.qty !== to.qty) parts.push(`quantity ${from.qty} → ${to.qty}`);
      if (from.printedCount !== to.printedCount) parts.push(`printed ${from.printedCount} → ${to.printedCount}`);
      for (const c of ctx.columns) {
        const a = from.values[c.key];
        const b = to.values[c.key];
        if (String(a ?? "") !== String(b ?? "")) parts.push(`${c.label} ${isEmpty(a) ? NONE : a} → ${isEmpty(b) ? NONE : b}`);
      }
      return `Row changed (${rowValues(from, ctx.columns) || "no values"}): ${parts.join("; ")}`;
    }
  }

  const label = LABELS[e.field] ?? e.field;
  return `${label}: ${formatValue(e.field, e.from, ctx)} → ${formatValue(e.field, e.to, ctx)}`;
}
