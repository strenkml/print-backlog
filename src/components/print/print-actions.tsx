"use client";

import { Archive, ArchiveRestore, ArrowRightLeft, Copy, HelpCircle, Pencil, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { archiveAction, deleteAction, duplicateAction, moveAction, needsInfoAction, publishAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

export function PrintActions({
  printId,
  canEdit,
  canDelete,
  canDuplicate,
  canMove,
  columns,
  currentColumnId,
  isAdmin,
  archived,
  needsInfo,
  isDraft = false,
}: {
  printId: string;
  canEdit: boolean;
  canDelete: boolean;
  canDuplicate: boolean;
  canMove: boolean;
  columns: { id: string; name: string }[];
  currentColumnId: string;
  isAdmin: boolean;
  archived: boolean;
  needsInfo: boolean;
  isDraft?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [askInfo, setAskInfo] = useState(false);
  const [note, setNote] = useState("");

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong");
      else done();
    });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button render={<Link href={`/prints/${printId}/edit`} />} nativeButton={false} variant="outline" size="sm">
            <Pencil className="size-4" /> Edit
          </Button>
        )}
        {isDraft && canEdit && (
          <Button size="sm" disabled={pending} onClick={() => run(() => publishAction(printId), () => {
            toast.success("Published");
            router.refresh();
          })}>
            <Send className="size-4" /> Publish
          </Button>
        )}
        {canMove && !archived && !isDraft && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={pending} />}>
              <ArrowRightLeft className="size-4" /> Move to…
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {columns
                .filter((c) => c.id !== currentColumnId)
                .map((c) => (
                  <DropdownMenuItem
                    key={c.id}
                    onClick={() => run(() => moveAction(printId, c.id, null), () => {
                      toast.success(`Moved to ${c.name}`);
                      router.refresh();
                    })}
                  >
                    {c.name}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {canDuplicate && !isDraft && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await duplicateAction(printId);
                if (!res.ok) {
                    toast.error(res.error);
                    return;
                  }
                toast.success("Added a copy to the board");
                router.push(`/prints/${res.data.id}`);
              })
            }
          >
            <Copy className="size-4" /> Reprint
          </Button>
        )}
        {isAdmin && !isDraft && (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => run(() => archiveAction(printId, !archived), () => router.refresh())}
            >
              {archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              {archived ? "Restore" : "Archive"}
            </Button>
            {needsInfo ? (
              <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => needsInfoAction(printId, null), () => router.refresh())}>
                <HelpCircle className="size-4" /> Clear needs-info
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setAskInfo((v) => !v)}>
                <HelpCircle className="size-4" /> Needs info
              </Button>
            )}
          </>
        )}
        {canDelete && !confirmDelete && (
          <Button variant="ghost" size="sm" className="text-red-700" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="size-4" /> Delete
          </Button>
        )}
      </div>

      {confirmDelete && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 p-2 text-sm">
          <span>{isDraft ? "Delete this draft?" : "Delete this print? It leaves the board; its history is kept."}</span>
          <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteAction(printId), () => router.replace(isDraft ? "/drafts" : "/"))}>
            Delete
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
        </div>
      )}

      {askInfo && !needsInfo && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => needsInfoAction(printId, note), () => {
              setAskInfo(false);
              setNote("");
              router.refresh();
            });
          }}
        >
          <Input aria-label="What do you need to know?" placeholder="What do you need to know?" value={note} onChange={(e) => setNote(e.target.value)} className="max-w-md" maxLength={500} />
          <Button size="sm" type="submit" disabled={pending || !note.trim()}>
            Ask
          </Button>
        </form>
      )}
    </div>
  );
}
