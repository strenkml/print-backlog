"use client";

import { AlertTriangle, CalendarClock, GripVertical, HelpCircle } from "lucide-react";
import Link from "next/link";
import type { HTMLAttributes } from "react";
import { cardProgress } from "@/lib/progress";
import { formatEstimate, formatNeedBy } from "@/lib/format";
import { materialLabel } from "@/lib/materials";
import { cn } from "@/lib/utils";
import type { BoardCard } from "@/server/services/types";
import { MoveMenu } from "./move-menu";

const PRIORITY_STYLE: Record<string, string> = {
  urgent: "bg-red-100 text-red-800",
  high: "bg-orange-100 text-orange-800",
  low: "bg-zinc-100 text-zinc-600",
};
const PRIORITY_LABEL: Record<string, string> = { urgent: "Urgent", high: "High", low: "Low" };

export type PrintCardProps = {
  card: BoardCard;
  showRequester: boolean;
  canMove: boolean;
  columns: { id: string; name: string }[];
  /** Card sits in a done column: overdue styling is suppressed. */
  isDone: boolean;
  /** Local date, YYYY-MM-DD. */
  today: string;
  labelsById: Record<string, { name: string; color: string }>;
  onMove: (columnId: string) => void;
  /** Props from dnd-kit's useSortable (listeners + attributes) for the drag handle. */
  handleProps?: HTMLAttributes<HTMLButtonElement>;
};

export function PrintCard({
  card,
  showRequester,
  canMove,
  columns,
  isDone,
  today,
  labelsById,
  onMove,
  handleProps,
}: PrintCardProps) {
  const progress = cardProgress(card);
  const hasRows = card.rowQty > 0;
  const overdue = !isDone && !!card.needBy && card.needBy < today;
  const estimate = formatEstimate(card.estMinutes, card.estGrams);
  const color = card.color ?? (card.colorAnyOk ? "any color" : null);

  return (
    <article
      data-needs-info={card.needsInfo}
      className={cn(
        "rounded-md border bg-white p-2.5 text-sm shadow-sm",
        card.needsInfo ? "border-amber-400 ring-1 ring-amber-300" : "border-zinc-200",
      )}
    >
      <div className="flex items-start gap-1">
        {canMove && (
          <button
            type="button"
            aria-label="Drag to move"
            className="mt-0.5 shrink-0 cursor-grab touch-none text-zinc-400 hover:text-zinc-700"
            {...handleProps}
          >
            <GripVertical className="size-4" />
          </button>
        )}
        <Link href={`/prints/${card.id}`} className="min-w-0 flex-1 break-words font-medium hover:underline">
          {card.title}
        </Link>
        {canMove && <MoveMenu columns={columns} currentColumnId={card.columnId} onMove={onMove} />}
      </div>

      {card.thumbnailId && (
        // eslint-disable-next-line @next/next/no-img-element -- authenticated endpoint; the image optimizer cannot fetch it
        <img
          src={`/api/attachments/${card.thumbnailId}?variant=thumb`}
          alt=""
          loading="lazy"
          className="mt-1.5 h-24 w-full rounded object-cover"
        />
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-600">
        <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-800">
          {materialLabel(card.material, card.materialOther)}
        </span>
        {color && <span>{color}</span>}
        {hasRows ? (
          <span className="ml-auto font-medium text-zinc-800">{`${progress.printed}/${progress.total}`}</span>
        ) : (
          card.quantity > 1 && <span className="ml-auto font-medium text-zinc-800">{`×${card.quantity}`}</span>
        )}
      </div>

      {hasRows && (
        <div className="mt-1.5 h-1 overflow-hidden rounded bg-zinc-100" aria-hidden>
          <div
            className="h-full bg-emerald-500"
            style={{ width: `${Math.round((progress.printed / progress.total) * 100)}%` }}
          />
        </div>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
        {PRIORITY_LABEL[card.priority] && (
          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium", PRIORITY_STYLE[card.priority])}>
            {card.priority === "urgent" && <AlertTriangle className="size-3" />}
            {PRIORITY_LABEL[card.priority]}
          </span>
        )}
        {card.needBy && (
          <span
            data-overdue={overdue}
            className={cn(
              "inline-flex items-center gap-1 rounded px-1.5 py-0.5",
              overdue ? "bg-red-100 font-medium text-red-800" : "bg-zinc-100 text-zinc-700",
            )}
          >
            <CalendarClock className="size-3" />
            <span>{formatNeedBy(card.needBy)}</span>
          </span>
        )}
        {card.needsInfo && (
          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">
            <HelpCircle className="size-3" />
            Needs info
          </span>
        )}
        {card.labelIds.map((id) => {
          const l = labelsById[id];
          return l ? (
            <span key={id} className="rounded px-1.5 py-0.5 text-white" style={{ backgroundColor: l.color }}>
              {l.name}
            </span>
          ) : null;
        })}
      </div>

      {(estimate || showRequester) && (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-zinc-500">
          <span>{estimate}</span>
          {showRequester && <span className="truncate">{card.requesterName}</span>}
        </div>
      )}
    </article>
  );
}
