"use client";

import { useState } from "react";
import { updateAppSettingsAction } from "@/app/(app)/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AppSettingsDTO } from "@/server/services/settings";
import { useRun } from "./use-run";

export function AppSettingsForm({ settings }: { settings: AppSettingsDTO }) {
  const { run, pending } = useRun();
  const [days, setDays] = useState(String(settings.archiveAfterDays));
  const [server, setServer] = useState(settings.ntfyServerUrl ?? "");
  const [token, setToken] = useState("");
  const [clearToken, setClearToken] = useState(false);

  return (
    <form
      className="max-w-xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            updateAppSettingsAction({
              archiveAfterDays: Number(days),
              ntfyServerUrl: server.trim() || null,
              // undefined keeps the stored token; null clears it
              ntfyToken: clearToken ? null : token.trim() || undefined,
            }),
          { ok: "Settings saved", after: () => { setToken(""); setClearToken(false); } },
        );
      }}
    >
      <div className="space-y-1">
        <label htmlFor="archiveDays" className="text-sm font-medium">Archive done prints after (days)</label>
        <Input id="archiveDays" type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} className="w-32" />
        <p className="text-xs text-zinc-500">Prints in a column marked done are archived this long after they finish.</p>
      </div>
      <div className="space-y-1">
        <label htmlFor="ntfyServer" className="text-sm font-medium">ntfy server</label>
        <Input id="ntfyServer" type="url" placeholder="https://ntfy.sh" value={server} onChange={(e) => setServer(e.target.value)} />
        <p className="text-xs text-zinc-500">Leave empty to turn push notifications off (the in-app bell still works).</p>
      </div>
      <div className="space-y-1">
        <label htmlFor="ntfyToken" className="text-sm font-medium">ntfy access token</label>
        <Input id="ntfyToken" type="password" autoComplete="off" placeholder={settings.hasNtfyToken ? "Saved. Type to replace." : "Optional"} value={token} onChange={(e) => setToken(e.target.value)} disabled={clearToken} />
        {settings.hasNtfyToken && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={clearToken} onChange={(e) => setClearToken(e.target.checked)} /> Remove the saved token
          </label>
        )}
      </div>
      <details className="rounded-lg border border-zinc-200 bg-card px-4 py-3 text-sm">
        <summary className="cursor-pointer select-none font-medium">Setting up ntfy</summary>
        <div className="mt-3 space-y-2 text-zinc-700">
          <p>
            <strong>Quickest:</strong> enter <code className="rounded bg-zinc-100 px-1 py-0.5">https://ntfy.sh</code> and leave the token empty. Everyone then
            follows the steps under Settings &gt; Notifications. Topics are long random names, which is what keeps them private on the public server.
          </p>
          <p>
            <strong>Your own server:</strong> enter its address. If it needs a login, create an access token for the account that may publish
            (<code className="rounded bg-zinc-100 px-1 py-0.5">ntfy token add USER</code>) and paste it above. Each person also needs read access to their topic in the ntfy app.
          </p>
          <p>
            <strong>iPhone with your own server:</strong> add <code className="rounded bg-zinc-100 px-1 py-0.5">upstream-base-url: &quot;https://ntfy.sh&quot;</code> to the
            server config, or iOS will not get messages promptly.
          </p>
          <p>The server address you save here is what people see in their setup steps. Each person can send themselves a test push from Settings.</p>
        </div>
      </details>
      <Button type="submit" disabled={pending}>Save settings</Button>
    </form>
  );
}
