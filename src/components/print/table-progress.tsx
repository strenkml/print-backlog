"use client";

import { Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { setPrintedAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import type { TableColumnDef } from "@/db/schema";
import type { TableRowSnapshot } from "@/server/history";

/** Read-only checklist table; admins get +/- to record how many of each row are printed. */
export function TableProgress({
  printId,
  columns,
  rows,
  canEditPrinted,
}: {
  printId: string;
  columns: TableColumnDef[];
  rows: TableRowSnapshot[];
  canEditPrinted: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const total = rows.reduce((n, r) => n + r.qty, 0);
  const printed = rows.reduce((n, r) => n + r.printedCount, 0);

  const set = (row: TableRowSnapshot, n: number) =>
    start(async () => {
      const res = await setPrintedAction(printId, row.id, n);
      if (!res.ok) {
                    toast.error(res.error);
                    return;
                  }
      router.refresh();
    });

  return (
    <div className="space-y-1">
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
              {columns.map((c) => (
                <th key={c.key} className="py-1 pr-4 font-normal">
                  {c.label}
                  {c.unit ? ` (${c.unit})` : ""}
                </th>
              ))}
              <th className="py-1 pr-4 font-normal">Qty</th>
              <th className="py-1 font-normal">Printed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.printedCount >= r.qty ? "text-zinc-400 line-through" : undefined}>
                {columns.map((c) => (
                  <td key={c.key} className="py-1 pr-4">
                    {String(r.values[c.key] ?? "")}
                  </td>
                ))}
                <td className="py-1 pr-4">{r.qty}</td>
                <td className="py-1">
                  <span className="inline-flex items-center gap-1 no-underline">
                    {canEditPrinted && (
                      <Button type="button" variant="ghost" size="icon" className="size-6" aria-label="One less printed" disabled={pending || r.printedCount <= 0} onClick={() => set(r, r.printedCount - 1)}>
                        <Minus className="size-3" />
                      </Button>
                    )}
                    <span aria-label="Printed count">{`${r.printedCount}/${r.qty}`}</span>
                    {canEditPrinted && (
                      <Button type="button" variant="ghost" size="icon" className="size-6" aria-label="One more printed" disabled={pending || r.printedCount >= r.qty} onClick={() => set(r, r.printedCount + 1)}>
                        <Plus className="size-3" />
                      </Button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-zinc-500">{`${printed} of ${total} printed`}</p>
    </div>
  );
}
