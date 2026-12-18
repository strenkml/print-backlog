"use client";

import { ArchiveRestore } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { archiveAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { materialLabel } from "@/lib/materials";
import type { BoardCard } from "@/server/services/types";

export type ArchiveItem = { card: BoardCard; columnName: string };

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function RestoreButton({ card }: { card: BoardCard }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      aria-label={`Restore ${card.title}`}
      onClick={() =>
        start(async () => {
          const res = await archiveAction(card.id, false);
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success("Restored to the board");
          router.refresh();
        })
      }
    >
      <ArchiveRestore className="size-4" /> Restore
    </Button>
  );
}

export function ArchiveList({ items, showRequester, canRestore }: { items: ArchiveItem[]; showRequester: boolean; canRestore: boolean }) {
  if (items.length === 0) return <p className="text-sm text-zinc-500">Nothing archived.</p>;
  const sorted = [...items].sort((a, b) => (b.card.archivedAt?.getTime() ?? 0) - (a.card.archivedAt?.getTime() ?? 0));
  return (
    <div className="overflow-x-auto rounded-md border border-zinc-200 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500">
            <th className="px-3 py-2 font-normal">Print</th>
            {showRequester && <th className="px-3 py-2 font-normal">Requester</th>}
            <th className="px-3 py-2 font-normal">Material</th>
            <th className="px-3 py-2 font-normal">Qty</th>
            <th className="px-3 py-2 font-normal">Archived</th>
            {canRestore && <th className="px-3 py-2" />}
          </tr>
        </thead>
        <tbody>
          {sorted.map(({ card, columnName }) => (
            <tr key={card.id} className="border-b border-zinc-100 last:border-0">
              <td className="px-3 py-2">
                <Link href={`/prints/${card.id}`} className="font-medium text-blue-700 hover:underline">
                  {card.title}
                </Link>
                <span className="ml-2 text-xs text-zinc-500">{columnName}</span>
              </td>
              {showRequester && <td className="px-3 py-2">{card.requesterName}</td>}
              <td className="px-3 py-2">{materialLabel(card.material, card.materialOther)}</td>
              <td className="px-3 py-2">{card.rowQty > 0 ? card.rowQty : card.quantity}</td>
              <td className="px-3 py-2 text-zinc-600">{card.archivedAt ? day(card.archivedAt) : ""}</td>
              {canRestore && (
                <td className="px-3 py-2 text-right">
                  <RestoreButton card={card} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
