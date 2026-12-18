"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { ReactNode } from "react";
import { formatEstimate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BoardColumn } from "@/server/services/types";

export function ColumnShell({
  column,
  sortable,
  children,
}: {
  column: BoardColumn;
  /** Wrap in dnd-kit droppable/sortable contexts (only when the user can move cards). */
  sortable: boolean;
  children: ReactNode;
}) {
  const minutes = column.cards.reduce((n, c) => n + (c.estMinutes ?? 0), 0);
  const grams = column.cards.reduce((n, c) => n + (c.estGrams ?? 0), 0);
  const total = formatEstimate(minutes || null, grams || null);

  return (
    <section className="flex w-72 shrink-0 flex-col rounded-lg bg-zinc-100 p-2" aria-label={column.name}>
      <header className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="text-sm font-semibold text-zinc-800">
          {column.name} <span className="font-normal text-zinc-500">{column.cards.length}</span>
        </h2>
        {total && <span className="text-xs text-zinc-500">{total}</span>}
      </header>
      {sortable ? <DroppableList column={column}>{children}</DroppableList> : <div className="flex flex-col gap-2">{children}</div>}
    </section>
  );
}

function DroppableList({ column, children }: { column: BoardColumn; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  return (
    <SortableContext items={column.cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
      <div ref={setNodeRef} className={cn("flex min-h-16 flex-col gap-2 rounded-md", isOver && "bg-zinc-200/60")}>
        {children}
      </div>
    </SortableContext>
  );
}
