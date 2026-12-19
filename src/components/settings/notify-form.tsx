"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { saveNotifyAction, sendTestPushAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { NotifyPrefs, NtfyPriorities } from "@/db/schema";
import { NTFY_PRIORITY_NAMES, notifyEventsFor } from "@/lib/notify-events";

/** Copies text. The async clipboard API needs https or localhost, so fall back to a hidden textarea for plain http. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

async function copyTopic(topic: string) {
  if (await copyText(topic)) toast.success("Topic copied");
  else toast.error("Could not copy. Select the topic and copy it by hand.");
}

export function NotifyForm({
  initialTopic,
  initialPrefs,
  initialPriorities,
  role,
}: {
  initialTopic: string | null;
  initialPrefs: NotifyPrefs;
  initialPriorities: NtfyPriorities;
  role: "admin" | "member";
}) {
  const [enabled, setEnabled] = useState(initialTopic !== null);
  const [prefs, setPrefs] = useState<NotifyPrefs>(initialPrefs);
  const [priorities, setPriorities] = useState<NtfyPriorities>(initialPriorities);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  async function save() {
    setBusy(true);
    const res = await saveNotifyAction({ ntfyEnabled: enabled, prefs, priorities });
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    setDirty(false);
    toast.success("Notification settings saved");
  }

  async function test() {
    setBusy(true);
    const res = await sendTestPushAction();
    setBusy(false);
    if (res.ok) toast.success("Test push sent. Check your phone.");
    else toast.error(res.error);
  }

  return (
    <div className="max-w-xl space-y-4">
      <div className="space-y-1">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => { setEnabled(e.target.checked); setDirty(true); }} />
          Push notifications (ntfy)
        </label>
        {enabled && initialTopic && !dirty ? (
          <div className="space-y-1.5 text-xs text-zinc-500">
            <p>Subscribe to this topic in the ntfy app, then send a test.</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 break-all rounded bg-zinc-100 px-1.5 py-1 text-sm text-zinc-800 select-all">{initialTopic}</code>
              <Button type="button" variant="outline" size="sm" onClick={() => copyTopic(initialTopic)}>
                <Copy className="size-3.5" /> Copy
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">
            {enabled ? "Save to get your private topic name." : "Turn on to get a private topic to subscribe to in the ntfy app."}
          </p>
        )}
      </div>
      {enabled && (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-medium">Notify me when</legend>
          {notifyEventsFor(role).map((e) => (
            <div key={e.type} className="flex items-center gap-2 py-0.5 text-sm">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={prefs[e.type] !== false}
                  onChange={(ev) => { setPrefs((p) => ({ ...p, [e.type]: ev.target.checked })); setDirty(true); }}
                />
                <span className="truncate">{e.label}</span>
              </label>
              <select
                aria-label={`Push priority for: ${e.label}`}
                title={"note" in e ? `Standard: ${NTFY_PRIORITY_NAMES[e.priority]}, ${e.note.toLowerCase()}` : undefined}
                className={cn(
                  "h-8 shrink-0 rounded-md border border-zinc-300 bg-card px-1.5 text-xs",
                  (priorities[e.type] ?? e.priority) >= 4 && "border-amber-400 bg-amber-50 text-amber-900",
                )}
                value={priorities[e.type] ?? ""}
                onChange={(ev) => {
                  const v = Number(ev.target.value);
                  setPriorities((p) => {
                    const next = { ...p };
                    if (v >= 1 && v <= 5) next[e.type] = v as 1 | 2 | 3 | 4 | 5;
                    else delete next[e.type];
                    return next;
                  });
                  setDirty(true);
                }}
              >
                <option value="">
                  Standard ({NTFY_PRIORITY_NAMES[e.priority]}{"note" in e ? `, ${e.note.toLowerCase()}` : ""})
                </option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {NTFY_PRIORITY_NAMES[n]}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <p className="pt-1 text-xs text-zinc-500">The menu on the right sets the ntfy priority of the push. Higher priorities can make noise or vibrate more, depending on your ntfy app settings. Turning one off hides it from the bell and from push. You only ever hear about events that involve you.</p>
        </fieldset>
      )}
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy || !dirty}>Save</Button>
        <Button variant="outline" onClick={test} disabled={busy || dirty || !initialTopic}>Send test push</Button>
      </div>
    </div>
  );
}
