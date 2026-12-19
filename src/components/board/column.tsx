"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { ReactNode } from "react";
import { formatEstimate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BoardColumn } from "@/server/services/types";

/** Marker shade per column position: darker as work gets closer to done. Done columns are teal. */
const ACCENTS = ["bg-zinc-400", "bg-zinc-500", "bg-zinc-600", "bg-primary"];

export function ColumnShell({
  column,
  index = 0,
  sortable,
  children,
}: {
  column: BoardColumn;
  /** Position on the board, picks the accent color. */
  index?: number;
  /** Wrap in dnd-kit droppable/sortable contexts (only when the user can move cards). */
  sortable: boolean;
  children: ReactNode;
}) {
  const minutes = column.cards.reduce((n, c) => n + (c.estMinutes ?? 0), 0);
  const grams = column.cards.reduce((n, c) => n + (c.estGrams ?? 0), 0);
  const total = formatEstimate(minutes || null, grams || null);

  return (
    <section className="flex w-[85vw] max-w-80 shrink-0 flex-col rounded-xl border border-zinc-200 bg-zinc-100/70 p-2.5 sm:w-80" aria-label={column.name}>
      <header className="mb-2.5 flex items-center justify-between gap-2 px-1">
        <h2 className="flex min-w-0 items-center gap-2 text-[0.95rem] font-semibold text-zinc-800">
          <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", column.isDone ? "bg-teal-600" : ACCENTS[index % ACCENTS.length])} />
          <span className="truncate">{column.name}</span>
          <span className="rounded-md bg-zinc-200 px-1.5 py-px font-mono text-xs font-medium text-zinc-600">{column.cards.length}</span>
        </h2>
        {total && <span className="shrink-0 text-xs text-zinc-500">{total}</span>}
      </header>
      {sortable ? <DroppableList column={column}>{children}</DroppableList> : <div className="flex flex-col gap-2.5">{children}</div>}
    </section>
  );
}

function DroppableList({ column, children }: { column: BoardColumn; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  return (
    <SortableContext items={column.cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
      <div ref={setNodeRef} className={cn("flex min-h-16 flex-col gap-2.5 rounded-md", isOver && "bg-zinc-200/60")}>
        {children}
      </div>
    </SortableContext>
  );
}
