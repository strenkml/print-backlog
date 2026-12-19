"use client";

import { ArrowRightLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Touch-friendly alternative to dragging: pick the column to move the card to. */
export function MoveMenu({
  columns,
  currentColumnId,
  onMove,
}: {
  columns: { id: string; name: string }[];
  currentColumnId: string;
  onMove: (columnId: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Move to…" />}
      >
        <ArrowRightLeft className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {columns
          .filter((c) => c.id !== currentColumnId)
          .map((c) => (
            <DropdownMenuItem key={c.id} onSelect={() => onMove(c.id)}>
              {c.name}
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
