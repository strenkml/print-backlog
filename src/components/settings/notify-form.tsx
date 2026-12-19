"use client";

import { useState } from "react";
import { toast } from "sonner";
import { saveNotifyAction, sendTestPushAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import type { NotifyPrefs } from "@/db/schema";
import { NOTIFY_EVENTS } from "@/lib/notify-events";

export function NotifyForm({ initialTopic, initialPrefs }: { initialTopic: string | null; initialPrefs: NotifyPrefs }) {
  const [enabled, setEnabled] = useState(initialTopic !== null);
  const [prefs, setPrefs] = useState<NotifyPrefs>(initialPrefs);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  async function save() {
    setBusy(true);
    const res = await saveNotifyAction({ ntfyEnabled: enabled, prefs });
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
          <p className="text-xs text-zinc-500">
            Subscribe to <code className="rounded bg-zinc-100 px-1 py-0.5 text-zinc-800 select-all">{initialTopic}</code> in the ntfy app, then send a test.
          </p>
        ) : (
          <p className="text-xs text-zinc-500">
            {enabled ? "Save to get your private topic name." : "Turn on to get a private topic to subscribe to in the ntfy app."}
          </p>
        )}
      </div>
      {enabled && (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-medium">Notify me when</legend>
          {NOTIFY_EVENTS.map((e) => (
            <label key={e.type} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={prefs[e.type] !== false}
                onChange={(ev) => { setPrefs((p) => ({ ...p, [e.type]: ev.target.checked })); setDirty(true); }}
              />
              {e.label}
            </label>
          ))}
          <p className="pt-1 text-xs text-zinc-500">Turning one off hides it from the bell and from push. You only ever hear about events that involve you.</p>
        </fieldset>
      )}
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy || !dirty}>Save</Button>
        <Button variant="outline" onClick={test} disabled={busy || dirty || !initialTopic}>Send test push</Button>
      </div>
    </div>
  );
}
