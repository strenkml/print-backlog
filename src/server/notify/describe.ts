import type { DiffEntry } from "@/db/schema";

export type DescribeInput = {
  type: string;
  actorName: string | null;
  title: string;
  diff: DiffEntry[];
  meta: Record<string, unknown>;
};

/** One-line, human readable summary of a history event. */
export function describeEvent(e: DescribeInput): string {
  const who = e.actorName ?? "System";
  const t = `"${e.title}"`;
  switch (e.type) {
    case "created":
      return e.meta.duplicatedFrom ? `${who} requested a reprint of ${t}` : `${who} added ${t}`;
    case "updated": {
      const fields = e.diff.map((d) => d.field.split(/[.:]/)[0]).filter((f, i, a) => a.indexOf(f) === i);
      return fields.length ? `${who} edited ${t} (${fields.slice(0, 3).join(", ")})` : `${who} edited ${t}`;
    }
    case "moved":
      return `${who} moved ${t} to ${String(e.diff[0]?.to ?? "another column")}`;
    case "commented":
      return `${who} commented on ${t}`;
    case "needs_info_set":
      return `${who} needs info on ${t}${e.meta.note ? `: ${String(e.meta.note)}` : ""}`;
    case "needs_info_cleared":
      return `${who} answered the question on ${t}`;
    case "deleted":
      return `${who} deleted ${t}`;
    case "archived":
      return e.meta.auto ? `${t} was archived automatically` : `${who} archived ${t}`;
    case "restored":
      return `${who} restored ${t}`;
    case "duplicated":
      return `${who} duplicated ${t}`;
    case "attachment_added":
      return `${who} attached a file to ${t}`;
    case "attachment_removed":
      return `${who} removed a file from ${t}`;
    default:
      return `${who} changed ${t}`;
  }
}
