import { describeDiffEntry, type DiffContext } from "@/lib/diff-format";
import { formatDateTime } from "@/lib/format";
import type { HistoryItemDTO } from "@/server/services/comments";

export function HistoryTimeline({ items, ctx }: { items: HistoryItemDTO[]; ctx: DiffContext }) {
  if (items.length === 0) return <p className="text-sm text-zinc-500">No history yet.</p>;
  return (
    <ol className="space-y-3 border-l border-zinc-200 pl-4">
      {items.map((it) => (
        <li key={it.id} className="relative text-sm">
          <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-zinc-300" aria-hidden />
          <p className="text-zinc-800">{it.summary}</p>
          {it.diff.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs text-zinc-600">
              {it.diff.map((d, i) => (
                <li key={i}>{describeDiffEntry(d, ctx)}</li>
              ))}
            </ul>
          )}
          <time dateTime={it.createdAt} className="text-xs text-zinc-400">
            {formatDateTime(it.createdAt)}
          </time>
        </li>
      ))}
    </ol>
  );
}
