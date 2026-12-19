"use client";

import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragOverEvent,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { moveAction } from "@/app/(app)/actions";
import type { BoardCard, BoardColumn } from "@/server/services/types";
import { PrintCard, type PrintCardProps } from "./card";
import { ColumnShell } from "./column";

type Shared = Pick<PrintCardProps, "showRequester" | "today" | "labelsById">;

function SortableCard(props: Omit<PrintCardProps, "handleProps"> & { id: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
    >
      <PrintCard {...props} handleProps={{ ...attributes, ...listeners }} />
    </div>
  );
}

export function Board({
  columns: serverColumns,
  canMove,
  ...shared
}: { columns: BoardColumn[]; canMove: boolean } & Shared) {
  const [columns, setColumns] = useState(serverColumns);
  // Re-sync with the server whenever fresh data arrives (derive state from props, no effect).
  const [seen, setSeen] = useState(serverColumns);
  if (seen !== serverColumns) {
    setSeen(serverColumns);
    setColumns(serverColumns);
  }
  const [active, setActive] = useState<BoardCard | null>(null);
  const [, startTransition] = useTransition();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const colList = columns.map((c) => ({ id: c.id, name: c.name }));

  const columnOf = (id: string) =>
    columns.find((c) => c.id === id)?.id ?? columns.find((c) => c.cards.some((x) => x.id === id))?.id;

  function persist(cardId: string, columnId: string, beforeId: string | null) {
    startTransition(async () => {
      const res = await moveAction(cardId, columnId, beforeId);
      if (!res.ok) {
        toast.error(res.error);
        setColumns(serverColumns);
      }
    });
  }

  /** Menu move: optimistic append to the end of the target column. */
  function moveViaMenu(card: BoardCard, toColumnId: string) {
    setColumns((prev) =>
      prev.map((c) => {
        if (c.id === card.columnId) return { ...c, cards: c.cards.filter((x) => x.id !== card.id) };
        if (c.id === toColumnId) return { ...c, cards: [...c.cards, { ...card, columnId: toColumnId }] };
        return c;
      }),
    );
    persist(card.id, toColumnId, null);
  }

  function onDragStart(e: DragStartEvent) {
    setActive(columns.flatMap((c) => c.cards).find((c) => c.id === e.active.id) ?? null);
  }

  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    const from = columnOf(String(active.id));
    const to = columnOf(String(over.id));
    if (!from || !to || from === to) return;
    setColumns((prev) => {
      const card = prev.find((c) => c.id === from)!.cards.find((c) => c.id === active.id)!;
      const target = prev.find((c) => c.id === to)!;
      const overIndex = target.cards.findIndex((c) => c.id === over.id);
      const index = overIndex < 0 ? target.cards.length : overIndex;
      return prev.map((c) => {
        if (c.id === from) return { ...c, cards: c.cards.filter((x) => x.id !== active.id) };
        if (c.id === to) {
          const cards = [...c.cards];
          cards.splice(index, 0, { ...card, columnId: to });
          return { ...c, cards };
        }
        return c;
      });
    });
  }

  function onDragEnd({ active: a, over }: DragEndEvent) {
    setActive(null);
    if (!over) return setColumns(serverColumns);
    const toId = columnOf(String(over.id));
    if (!toId) return setColumns(serverColumns);

    let next = columns;
    const target = columns.find((c) => c.id === toId)!;
    const from = target.cards.findIndex((c) => c.id === a.id);
    const overIdx = target.cards.findIndex((c) => c.id === over.id);
    if (from >= 0 && overIdx >= 0 && from !== overIdx) {
      const cards = arrayMove(target.cards, from, overIdx);
      next = columns.map((c) => (c.id === toId ? { ...c, cards } : c));
      setColumns(next);
    }
    const list = next.find((c) => c.id === toId)!.cards;
    const idx = list.findIndex((c) => c.id === a.id);
    if (idx < 0) return;

    const original = serverColumns.find((c) => c.id === toId)?.cards ?? [];
    const unchanged = original.length === list.length && original.every((c, i) => c.id === list[i].id);
    if (unchanged) return;
    persist(String(a.id), toId, list[idx + 1]?.id ?? null);
  }

  const board = (
    <div className="flex items-start gap-4 overflow-x-auto pb-4">
      {columns.map((column, index) => (
        <ColumnShell key={column.id} column={column} index={index} sortable={canMove}>
          {column.cards.map((card) => {
            const props = {
              card,
              canMove,
              columns: colList,
              isDone: column.isDone,
              onMove: (toColumnId: string) => moveViaMenu(card, toColumnId),
              ...shared,
            };
            return canMove ? <SortableCard key={card.id} id={card.id} {...props} /> : <PrintCard key={card.id} {...props} />;
          })}
          {column.cards.length === 0 && <p className="px-1 py-4 text-center text-sm text-zinc-400">Nothing here</p>}
        </ColumnShell>
      ))}
    </div>
  );

  if (!canMove) return board;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActive(null);
        setColumns(serverColumns);
      }}
    >
      {board}
      <DragOverlay>
        {active ? (
          <PrintCard
            card={active}
            canMove={false}
            columns={colList}
            isDone={false}
            onMove={() => {}}
            {...shared}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
