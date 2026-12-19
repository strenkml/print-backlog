"use client";

import { useState } from "react";
import { Markdown, MarkdownHint } from "@/components/markdown";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/**
 * A textarea with Write and Preview tabs. Preview shows the text the way it will appear once saved.
 * The Write tab keeps the textarea (and its id/label) exactly as a plain textarea would have.
 */
export function MarkdownEditor({
  value,
  onChange,
  id,
  label,
  placeholder,
  rows = 3,
  hint = true,
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
  /** Accessible name when there is no visible <label htmlFor={id}>. */
  label?: string;
  placeholder?: string;
  rows?: number;
  /** Show the markdown reminder and syntax link under the Write tab. */
  hint?: boolean;
}) {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const tabClass = (active: boolean) =>
    cn(
      "-mb-px rounded-t-md border border-b-0 px-3 py-1 text-xs font-medium transition-colors",
      active ? "border-zinc-200 bg-card text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800",
    );

  return (
    <div className="space-y-1.5">
      <div role="tablist" aria-label="Editor mode" className="flex gap-1 border-b border-zinc-200">
        <button type="button" role="tab" aria-selected={tab === "write"} className={tabClass(tab === "write")} onClick={() => setTab("write")}>
          Write
        </button>
        <button type="button" role="tab" aria-selected={tab === "preview"} className={tabClass(tab === "preview")} onClick={() => setTab("preview")}>
          Preview
        </button>
      </div>
      {tab === "write" ? (
        <>
          <Textarea id={id} aria-label={label} rows={rows} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
          {hint && (
            <p className="text-xs text-zinc-500">
              <MarkdownHint />
            </p>
          )}
        </>
      ) : (
        <div role="tabpanel" aria-label="Preview" className="min-h-16 rounded-lg border border-zinc-200 bg-card px-2.5 py-2">
          {value.trim() ? <Markdown>{value}</Markdown> : <p className="text-sm text-zinc-500">Nothing to preview.</p>}
        </div>
      )}
    </div>
  );
}
