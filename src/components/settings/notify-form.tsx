"use client";

import { useState } from "react";
import { toast } from "sonner";
import { saveNotifyAction, sendTestPushAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { NotifyPrefs } from "@/db/schema";
import { NOTIFY_EVENTS } from "@/lib/notify-events";

export function NotifyForm({ initialTopic, initialPrefs }: { initialTopic: string | null; initialPrefs: NotifyPrefs }) {
  const [topic, setTopic] = useState(initialTopic ?? "");
  const [prefs, setPrefs] = useState<NotifyPrefs>(initialPrefs);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  async function save() {
    setBusy(true);
    const res = await saveNotifyAction({ ntfyTopic: topic.trim() || null, prefs });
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
        <label htmlFor="ntfyTopic" className="text-sm font-medium">Your ntfy topic</label>
        <Input id="ntfyTopic" value={topic} placeholder="e.g. matt-prints-8f3k2" autoComplete="off" onChange={(e) => { setTopic(e.target.value); setDirty(true); }} maxLength={64} />
        <p className="text-xs text-zinc-500">Subscribe to this topic in the ntfy app. Use something hard to guess: anyone who knows a topic name can read it. Save first, then send a test.</p>
      </div>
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
      <div className="flex gap-2">
        <Button onClick={save} disabled={busy || !dirty}>Save</Button>
        <Button variant="outline" onClick={test} disabled={busy || dirty || !topic.trim()}>Send test push</Button>
      </div>
    </div>
  );
}
