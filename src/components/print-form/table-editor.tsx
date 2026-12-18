"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TableColumnDef } from "@/db/schema";
import { NumberCell } from "./number-cell";

export type TableRowValue = {
  id?: string;
  values: Record<string, string | number | null>;
  qty: number;
  printedCount: number;
};
export type TableEditorValue = { columns: TableColumnDef[]; rows: TableRowValue[] };

const MAX_COLUMNS = 8;
const MAX_ROWS = 100;

const hasValue = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";

/** Checklist table: custom columns (length, width, …), one row per size with a quantity. */
export function TableEditor({
  value,
  onChange,
  canEditPrinted,
}: {
  value: TableEditorValue;
  onChange: (v: TableEditorValue) => void;
  /** Admins can set how many of each row are printed. */
  canEditPrinted: boolean;
}) {
  const { columns, rows } = value;
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const total = rows.reduce((n, r) => n + r.qty, 0);

  const addColumn = () => {
    let n = columns.length + 1;
    while (columns.some((c) => c.key === `c${n}`)) n++;
    onChange({ ...value, columns: [...columns, { key: `c${n}`, label: `Column ${columns.length + 1}` }] });
  };
  const patchColumn = (key: string, patch: Partial<TableColumnDef>) =>
    onChange({ ...value, columns: columns.map((c) => (c.key === key ? { ...c, ...patch } : c)) });
  const removeColumn = (key: string) => {
    setConfirmKey(null);
    onChange({
      columns: columns.filter((c) => c.key !== key),
      rows: rows.map((r) => ({ ...r, values: Object.fromEntries(Object.entries(r.values).filter(([k]) => k !== key)) })),
    });
  };
  const requestRemoveColumn = (key: string) =>
    rows.some((r) => hasValue(r.values[key])) ? setConfirmKey(key) : removeColumn(key);

  const patchRow = (i: number, patch: Partial<TableRowValue>) =>
    onChange({ ...value, rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  const confirmCol = columns.find((c) => c.key === confirmKey);
  const confirmCount = confirmKey ? rows.filter((r) => hasValue(r.values[confirmKey])).length : 0;

  return (
    <div className="space-y-2">
      {confirmCol && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm">
          <span>
            Removing “{confirmCol.label}”: {confirmCount} {confirmCount === 1 ? "value" : "values"} will be lost.
          </span>
          <Button type="button" size="sm" variant="destructive" onClick={() => removeColumn(confirmCol.key)}>
            Remove anyway
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setConfirmKey(null)}>
            Cancel
          </Button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-max border-separate border-spacing-1 text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500">
              <th className="w-8 font-normal">#</th>
              {columns.map((c, i) => (
                <th key={c.key} className="font-normal">
                  <div className="flex items-center gap-1">
                    <Input aria-label={`Column ${i + 1} name`} value={c.label} className="h-8 w-28" onChange={(e) => patchColumn(c.key, { label: e.target.value })} />
                    <Input aria-label={`Column ${i + 1} unit`} placeholder="unit" value={c.unit ?? ""} className="h-8 w-14" onChange={(e) => patchColumn(c.key, { unit: e.target.value || undefined })} />
                    <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`Remove column ${c.label}`} onClick={() => requestRemoveColumn(c.key)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </th>
              ))}
              <th className="font-normal">Qty</th>
              {canEditPrinted && <th className="font-normal">Printed</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id ?? i}>
                <td className="text-zinc-500">{i + 1}</td>
                {columns.map((c) => (
                  <td key={c.key}>
                    <Input
                      aria-label={`${c.label}, row ${i + 1}`}
                      className="h-8 w-28"
                      value={r.values[c.key] ?? ""}
                      onChange={(e) => patchRow(i, { values: { ...r.values, [c.key]: e.target.value } })}
                    />
                  </td>
                ))}
                <td>
                  <NumberCell label={`Quantity, row ${i + 1}`} className="h-8 w-20" value={r.qty} min={1} max={999} onCommit={(qty) => patchRow(i, { qty, printedCount: Math.min(r.printedCount, qty) })} />
                </td>
                {canEditPrinted && (
                  <td>
                    <NumberCell label={`Printed, row ${i + 1}`} className="h-8 w-20" value={r.printedCount} min={0} max={r.qty} onCommit={(printedCount) => patchRow(i, { printedCount })} />
                  </td>
                )}
                <td>
                  <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`Remove row ${i + 1}`} onClick={() => onChange({ ...value, rows: rows.filter((_, j) => j !== i) })}>
                    <Trash2 className="size-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={columns.length >= MAX_COLUMNS} onClick={addColumn}>
          <Plus className="size-4" /> Add column
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= MAX_ROWS}
          onClick={() => onChange({ ...value, rows: [...rows, { values: {}, qty: 1, printedCount: 0 }] })}
        >
          <Plus className="size-4" /> Add row
        </Button>
        <span className="ml-auto text-sm font-medium">
          Total: {total} {total === 1 ? "piece" : "pieces"}
        </span>
      </div>
    </div>
  );
}
