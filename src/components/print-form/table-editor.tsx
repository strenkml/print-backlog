"use client";

import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Columns3, GripVertical, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { TableColumnDef } from "@/db/schema";
import { cn } from "@/lib/utils";
import { NumberCell } from "./number-cell";

/** Cell inputs sit flush in the grid: no border until focused. */
const cellInput = "h-9 w-full rounded-none border-transparent bg-transparent px-2 shadow-none focus-visible:relative focus-visible:z-10 focus-visible:border-ring focus-visible:bg-card";
const th = "border border-zinc-200 bg-zinc-100 px-2 py-2 text-left text-xs font-semibold text-zinc-700";
const td = "border border-zinc-200 p-0";

/**
 * A cell input whose column grows to fit its text: an invisible copy of the value sits in the same
 * grid cell, so the cell is as wide as the longest value in the column (never narrower than 5rem).
 */
/**
 * Left and right only leave a cell once the caret is at that edge, or the whole value is selected
 * (which is how a cell looks right after arriving in it). Number inputs report no caret and always count.
 */
function atEdge(input: HTMLInputElement, edge: "start" | "end"): boolean {
  const { selectionStart: from, selectionEnd: to, value } = input;
  if (from === null || to === null) return true;
  if (from === 0 && to === value.length) return true;
  return from === to && from === (edge === "start" ? 0 : value.length);
}

function FitInput({ value, label, onChange, inputProps }: { value: string; label: string; onChange: (v: string) => void; inputProps?: React.ComponentProps<"input"> }) {
  return (
    <div className="grid min-w-20">
      <span aria-hidden className="invisible col-start-1 row-start-1 h-9 whitespace-pre px-2 text-sm leading-9">
        {value || " "}
      </span>
      <Input {...inputProps} aria-label={label} className={cn(cellInput, "col-start-1 row-start-1")} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function SortableColumn({
  column,
  index,
  onPatch,
  onRemove,
}: {
  column: TableColumnDef;
  index: number;
  onPatch: (patch: Partial<TableColumnDef>) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: column.key });
  const name = column.label.trim() || `column ${index + 1}`;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex items-center gap-1.5 rounded-lg bg-popover", isDragging && "relative z-10 shadow-lg ring-1 ring-zinc-300")}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        aria-label={`Reorder ${name}`}
        className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <Input aria-label={`Column ${index + 1} name`} placeholder="Name, e.g. Length" value={column.label} maxLength={60} className="min-w-0 flex-1" onChange={(e) => onPatch({ label: e.target.value })} />
      <Input aria-label={`Column ${index + 1} unit`} placeholder="Unit (optional)" value={column.unit ?? ""} maxLength={10} className="w-32 shrink-0" onChange={(e) => onPatch({ unit: e.target.value || undefined })} />
      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Remove column ${name}`} onClick={onRemove}>
        <Trash2 className="size-4" />
      </Button>
    </li>
  );
}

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

/**
 * Checklist table: one row per size with a quantity. The custom columns (length, width, …) are
 * set up in an "Edit columns" dialog so the table itself stays clean.
 */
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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const total = rows.reduce((n, r) => n + r.qty, 0);

  // Enter in a cell never submits the form: on the last row it adds a row, elsewhere it drops to the row below. Either way the caret lands in the first column. Arrow keys move between cells.
  const tableRef = useRef<HTMLTableElement>(null);
  const pendingFocus = useRef<{ row: number; col: number } | null>(null);
  const focusCell = (row: number, col: number) => {
    const el = tableRef.current?.querySelector<HTMLInputElement>(`[data-row="${row}"][data-col="${col}"]`);
    el?.focus();
    el?.select();
  };
  useEffect(() => {
    if (!pendingFocus.current) return;
    focusCell(pendingFocus.current.row, pendingFocus.current.col);
    pendingFocus.current = null;
  }, [rows.length]);
  const lastCol = columns.length + (canEditPrinted ? 1 : 0);
  const cell = (row: number, col: number): React.ComponentProps<"input"> => ({
    "data-row": row,
    "data-col": col,
    onKeyDown: (e) => {
      if (e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const input = e.currentTarget;
      if (e.key === "Enter") {
        e.preventDefault();
        if (row < rows.length - 1) focusCell(row + 1, 0);
        else if (rows.length < MAX_ROWS) {
          pendingFocus.current = { row: rows.length, col: 0 };
          onChange({ ...value, rows: [...rows, { values: {}, qty: 1, printedCount: 0 }] });
        }
      } else if (e.key === "ArrowDown" && row < rows.length - 1) {
        e.preventDefault();
        focusCell(row + 1, col);
      } else if (e.key === "ArrowUp" && row > 0) {
        e.preventDefault();
        focusCell(row - 1, col);
      } else if (e.key === "ArrowLeft" && col > 0 && atEdge(input, "start")) {
        e.preventDefault();
        focusCell(row, col - 1);
      } else if (e.key === "ArrowRight" && col < lastCol && atEdge(input, "end")) {
        e.preventDefault();
        focusCell(row, col + 1);
      }
    },
  } as React.ComponentProps<"input">);

  const addColumn = () => {
    let n = columns.length + 1;
    while (columns.some((c) => c.key === `c${n}`)) n++;
    onChange({ ...value, columns: [...columns, { key: `c${n}`, label: "" }] });
  };
  const patchColumn = (key: string, patch: Partial<TableColumnDef>) =>
    onChange({ ...value, columns: columns.map((c) => (c.key === key ? { ...c, ...patch } : c)) });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = columns.findIndex((c) => c.key === active.id);
    const to = columns.findIndex((c) => c.key === over.id);
    if (from >= 0 && to >= 0) onChange({ ...value, columns: arrayMove(columns, from, to) });
  };
  const dropColumns = (keys: Set<string>, base: TableEditorValue = value) =>
    onChange({
      columns: base.columns.filter((c) => !keys.has(c.key)),
      rows: base.rows.map((r) => ({ ...r, values: Object.fromEntries(Object.entries(r.values).filter(([k]) => !keys.has(k))) })),
    });
  const removeColumn = (key: string) => {
    setConfirmKey(null);
    dropColumns(new Set([key]));
  };
  const requestRemoveColumn = (key: string) =>
    rows.some((r) => hasValue(r.values[key])) ? setConfirmKey(key) : removeColumn(key);

  // Closing the dialog discards columns that never got a name.
  const closeDialog = () => {
    setConfirmKey(null);
    setDialogOpen(false);
    const blank = new Set(columns.filter((c) => !c.label.trim()).map((c) => c.key));
    if (blank.size > 0) dropColumns(blank);
  };

  const patchRow = (i: number, patch: Partial<TableRowValue>) =>
    onChange({ ...value, rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  const confirmCol = columns.find((c) => c.key === confirmKey);
  const confirmCount = confirmKey ? rows.filter((r) => hasValue(r.values[confirmKey])).length : 0;

  return (
    <div className="space-y-2">
      <div className="w-fit max-w-full overflow-x-auto rounded-lg border border-zinc-200">
        <table ref={tableRef} className="border-collapse text-sm">
          <thead>
            <tr>
              <th className={cn(th, "w-10 text-center font-normal text-zinc-500")}>#</th>
              {columns.map((c) => (
                <th key={c.key} className={th}>
                  {c.label}
                  {c.unit && <span className="font-normal text-zinc-500"> ({c.unit})</span>}
                </th>
              ))}
              <th className={cn(th, "w-20")}>Qty</th>
              {canEditPrinted && <th className={cn(th, "w-20")}>Printed</th>}
              <th className={cn(th, "w-10")}>
                <span className="sr-only">Remove row</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 3 + (canEditPrinted ? 1 : 0)} className="border border-zinc-200 px-6 py-4 text-center text-zinc-500">
                  No rows yet. Add one for each size.
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={r.id ?? i} className="bg-card">
                <td className={cn(td, "bg-zinc-50 text-center text-xs text-zinc-500")}>{i + 1}</td>
                {columns.map((c, ci) => (
                  <td key={c.key} className={td}>
                    <FitInput
                      inputProps={cell(i, ci)}
                      label={`${c.label}, row ${i + 1}`}
                      value={String(r.values[c.key] ?? "")}
                      onChange={(v) => patchRow(i, { values: { ...r.values, [c.key]: v } })}
                    />
                  </td>
                ))}
                <td className={td}>
                  <NumberCell label={`Quantity, row ${i + 1}`} inputProps={cell(i, columns.length)} className={cellInput} value={r.qty} min={1} max={999} onCommit={(qty) => patchRow(i, { qty, printedCount: Math.min(r.printedCount, qty) })} />
                </td>
                {canEditPrinted && (
                  <td className={td}>
                    <NumberCell label={`Printed, row ${i + 1}`} inputProps={cell(i, columns.length + 1)} className={cellInput} value={r.printedCount} min={0} max={r.qty} onCommit={(printedCount) => patchRow(i, { printedCount })} />
                  </td>
                )}
                <td className={cn(td, "text-center")}>
                  <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Remove row ${i + 1}`} onClick={() => onChange({ ...value, rows: rows.filter((_, j) => j !== i) })}>
                    <Trash2 className="size-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= MAX_ROWS}
          onClick={() => onChange({ ...value, rows: [...rows, { values: {}, qty: 1, printedCount: 0 }] })}
        >
          <Plus className="size-4" /> Add row
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(true)}>
          <Columns3 className="size-4" /> Edit columns
        </Button>
        <span className="ml-auto text-sm font-medium">
          Total: {total} {total === 1 ? "piece" : "pieces"}
        </span>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => (open ? setDialogOpen(true) : closeDialog())}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit columns</DialogTitle>
            <DialogDescription>Add the measurements you want for each size, like length or width. The unit is optional. Drag the handle to reorder.</DialogDescription>
          </DialogHeader>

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

          {columns.length === 0 && <p className="text-sm text-zinc-500">No columns yet. Add one to start.</p>}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={columns.map((c) => c.key)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-2">
                {columns.map((c, i) => (
                  <SortableColumn key={c.key} column={c} index={i} onPatch={(patch) => patchColumn(c.key, patch)} onRemove={() => requestRemoveColumn(c.key)} />
                ))}
              </ul>
            </SortableContext>
          </DndContext>

          <DialogFooter className="items-center sm:justify-between">
            <Button type="button" variant="outline" size="sm" disabled={columns.length >= MAX_COLUMNS} onClick={addColumn}>
              <Plus className="size-4" /> Add column
            </Button>
            <Button type="button" onClick={closeDialog}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
