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
/** Left edge stripe so urgent work stands out at a glance. */
const PRIORITY_EDGE: Record<string, string> = { urgent: "border-l-red-600", high: "border-l-amber-400" };
const PRIORITY_LABEL: Record<string, string> = { urgent: "Urgent", high: "High", low: "Low" };

/** Five stacked bars that fill from the bottom as copies come off the printer, like layers building up. */
function LayerStack({ printed, total }: { printed: number; total: number }) {
  const filled = total > 0 ? Math.ceil((printed / total) * 5) : 0;
  const done = total > 0 && printed >= total;
  return (
    <span aria-hidden className="flex w-4 flex-col gap-px">
      {[4, 3, 2, 1, 0].map((i) => (
        <span key={i} className={cn("h-[3px] rounded-[1px]", i < filled ? (done ? "bg-teal-600" : "bg-primary") : "bg-zinc-200")} />
      ))}
    </span>
  );
}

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
        "rounded-lg border border-l-4 bg-card p-3 text-sm shadow-sm transition-shadow hover:shadow-md",
        PRIORITY_EDGE[card.priority] ?? "border-l-zinc-200",
        card.needsInfo ? "border-amber-400 ring-1 ring-amber-300" : "border-zinc-200",
      )}
    >
      <div className="flex items-start gap-1">
        {canMove && (
          <button
            type="button"
            aria-label="Drag to move"
            className="-ml-1 shrink-0 cursor-grab touch-none p-0.5 text-zinc-400 hover:text-zinc-700"
            {...handleProps}
          >
            <GripVertical className="size-5" />
          </button>
        )}
        <Link href={`/prints/${card.id}`} className="min-w-0 flex-1 break-words text-[0.95rem] font-semibold leading-snug hover:text-primary hover:underline">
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
          className="mt-2 h-28 w-full rounded-md object-cover"
        />
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.8rem] text-zinc-600">
        <span className="rounded-md bg-zinc-200/70 px-2 py-0.5 font-medium text-zinc-800">
          {materialLabel(card.material, card.materialOther)}
        </span>
        {color && <span>{color}</span>}
        {hasRows ? (
          <span className="ml-auto flex items-center gap-1.5 font-mono font-medium text-zinc-800">
            <LayerStack printed={progress.printed} total={progress.total} />
            {`${progress.printed}/${progress.total}`}
          </span>
        ) : (
          card.quantity > 1 && <span className="ml-auto font-mono font-medium text-zinc-800">{`×${card.quantity}`}</span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[0.8rem]">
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
        <div className="mt-2 flex items-center justify-between gap-2 text-[0.8rem] text-zinc-500">
          <span>{estimate}</span>
          {showRequester && <span className="truncate">{card.requesterName}</span>}
        </div>
      )}
    </article>
  );
}
