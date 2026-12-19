"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";
import {
  createColumnAction,
  deleteColumnAction,
  renameColumnAction,
  reorderColumnsAction,
  updateColumnFlagsAction,
} from "@/app/(app)/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRun } from "./use-run";

type Col = { id: string; name: string; isDone: boolean; notifyRequester: boolean; startsHere: boolean };

function ColumnRow({ col, index, all }: { col: Col; index: number; all: Col[] }) {
  const { run, pending } = useRun();
  const [name, setName] = useState(col.name);
  const [confirm, setConfirm] = useState(false);
  const ids = all.map((c) => c.id);
  const move = (to: number) => {
    const next = [...ids];
    [next[index], next[to]] = [next[to], next[index]];
    run(() => reorderColumnsAction(next));
  };

  return (
    <li className="space-y-2 rounded-md border border-zinc-200 bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" className="size-7" aria-label={`Move ${col.name} up`} disabled={pending || index === 0} onClick={() => move(index - 1)}>
          <ArrowUp className="size-4" />
        </Button>
        <Button size="icon" variant="ghost" className="size-7" aria-label={`Move ${col.name} down`} disabled={pending || index === all.length - 1} onClick={() => move(index + 1)}>
          <ArrowDown className="size-4" />
        </Button>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => renameColumnAction(col.id, name), { ok: "Renamed" });
          }}
        >
          <Input aria-label={`Name of ${col.name}`} value={name} onChange={(e) => setName(e.target.value)} className="w-48" maxLength={60} />
          <Button size="sm" type="submit" variant="outline" disabled={pending || name.trim() === col.name || !name.trim()}>
            Rename
          </Button>
        </form>
        {!confirm && (
          <Button size="sm" variant="ghost" className="ml-auto text-red-700" onClick={() => setConfirm(true)}>
            Delete
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={col.isDone} disabled={pending} onChange={(e) => run(() => updateColumnFlagsAction(col.id, { isDone: e.target.checked }))} />
          Counts as done (starts the archive timer)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={col.notifyRequester} disabled={pending} onChange={(e) => run(() => updateColumnFlagsAction(col.id, { notifyRequester: e.target.checked }))} />
          Tell the requester when a print moves here
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={col.startsHere} disabled={pending} onChange={(e) => run(() => updateColumnFlagsAction(col.id, { startsHere: e.target.checked }))} />
          New prints start here
        </label>
      </div>
      {confirm && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 p-2 text-sm">
          <span>Delete the &quot;{col.name}&quot; column? It must be empty.</span>
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteColumnAction(col.id), { ok: "Column deleted", after: () => setConfirm(false) })}>
            Delete
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
        </div>
      )}
    </li>
  );
}

export function ColumnsPanel({ columns }: { columns: Col[] }) {
  const { run, pending } = useRun();
  const [name, setName] = useState("");
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {columns.map((c, i) => (
          <ColumnRow key={`${c.id}:${c.name}:${c.isDone}:${c.notifyRequester}:${c.startsHere}`} col={c} index={i} all={columns} />
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createColumnAction(name), { ok: "Column added", after: () => setName("") });
        }}
      >
        <Input aria-label="New column name" placeholder="New column" value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs" maxLength={60} />
        <Button type="submit" disabled={pending || !name.trim()}>
          Add column
        </Button>
      </form>
    </div>
  );
}
