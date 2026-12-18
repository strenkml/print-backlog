"use client";

import { useState } from "react";
import {
  createLabelAction,
  createPrinterAction,
  deleteLabelAction,
  setPrinterActiveAction,
} from "@/app/(app)/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRun } from "./use-run";

export function PrintersPanel({ printers }: { printers: { id: string; name: string; active: boolean }[] }) {
  const { run, pending } = useRun();
  const [name, setName] = useState("");
  return (
    <div className="space-y-4">
      {printers.length === 0 && <p className="text-sm text-zinc-500">No printers yet.</p>}
      <ul className="space-y-2">
        {printers.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-md border border-zinc-200 bg-white p-3">
            <span className={p.active ? "" : "text-zinc-400 line-through"}>{p.name}</span>
            <Button size="sm" variant="outline" className="ml-auto" disabled={pending} onClick={() => run(() => setPrinterActiveAction(p.id, !p.active))}>
              {p.active ? "Retire" : "Reactivate"}
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createPrinterAction(name), { ok: "Printer added", after: () => setName("") });
        }}
      >
        <Input aria-label="New printer name" placeholder="New printer" value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs" maxLength={60} />
        <Button type="submit" disabled={pending || !name.trim()}>
          Add printer
        </Button>
      </form>
    </div>
  );
}

export function LabelsPanel({ labels }: { labels: { id: string; name: string; color: string }[] }) {
  const { run, pending } = useRun();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#64748b");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {labels.length === 0 && <p className="text-sm text-zinc-500">No labels yet.</p>}
      <ul className="space-y-2">
        {labels.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 rounded-md border border-zinc-200 bg-white p-3">
            <span className="size-3 rounded-full" style={{ backgroundColor: l.color }} aria-hidden />
            <span>{l.name}</span>
            {confirmId === l.id ? (
              <span role="alert" className="ml-auto flex items-center gap-2 text-sm">
                Remove from every print?
                <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteLabelAction(l.id), { ok: "Label deleted", after: () => setConfirmId(null) })}>
                  Delete
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirmId(null)}>
                  Cancel
                </Button>
              </span>
            ) : (
              <Button size="sm" variant="ghost" className="ml-auto text-red-700" aria-label={`Delete ${l.name}`} onClick={() => setConfirmId(l.id)}>
                Delete
              </Button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createLabelAction(name, color), { ok: "Label added", after: () => setName("") });
        }}
      >
        <Input aria-label="New label name" placeholder="New label" value={name} onChange={(e) => setName(e.target.value)} className="max-w-xs" maxLength={60} />
        <input aria-label="Label colour" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 rounded border border-zinc-300" />
        <Button type="submit" disabled={pending || !name.trim()}>
          Add label
        </Button>
      </form>
    </div>
  );
}
