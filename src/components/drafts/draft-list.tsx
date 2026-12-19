"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { deleteAction, publishAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

type Item = { id: string; title: string; requesterName: string; updatedAt: string };

export function DraftList({ items, showOwner }: { items: Item[]; showOwner: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">
        You have no drafts. Use “Save draft” on the new print form to keep one for later.
      </p>
    );
  }

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, message: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Something went wrong");
      else {
        toast.success(message);
        router.refresh();
      }
    });

  return (
    <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-card shadow-sm">
      {items.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <Link href={`/prints/${d.id}/edit`} className="font-medium hover:underline">
              {d.title}
            </Link>
            <p className="text-xs text-zinc-500">
              Edited{" "}
              <time dateTime={d.updatedAt} suppressHydrationWarning>
                {new Date(d.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </time>
              {showOwner ? ` · for ${d.requesterName}` : ""}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" render={<Link href={`/prints/${d.id}/edit`} />} nativeButton={false}>
              Edit
            </Button>
            <Button size="sm" disabled={pending} onClick={() => act(() => publishAction(d.id), "Published")}>
              Publish
            </Button>
            <Button size="sm" variant="ghost" className="text-red-700" disabled={pending} onClick={() => act(() => deleteAction(d.id), "Draft deleted")}>
              Delete
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
