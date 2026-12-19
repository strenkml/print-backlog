"use client";

import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LocalTime } from "@/components/local-time";
import { authClient } from "@/lib/auth-client";

function secretFromUri(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

export function TwoFactorPanel({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ uri: string; backupCodes: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error: err } = await authClient.twoFactor.enable({ password });
    setBusy(false);
    if (err || !data) return setError(err?.message ?? "Could not start setup. Check your password.");
    if (data.method !== "totp") return setError("Authenticator-app setup is not available.");
    setPassword("");
    setSetup({ uri: data.totpURI, backupCodes: data.backupCodes });
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, "") });
    setBusy(false);
    if (err) return setError("That code did not work. Check the time on your phone and try again.");
    setEnabled(true);
    setCode("");
    toast.success("Two-factor sign-in is on");
  }

  async function disable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await authClient.twoFactor.disable({ password });
    setBusy(false);
    if (err) return setError(err.message ?? "Could not turn it off. Check your password.");
    setPassword("");
    setEnabled(false);
    setSetup(null);
    toast.success("Two-factor sign-in is off");
  }

  if (setup && !enabled) {
    return (
      <div className="max-w-sm space-y-4">
        <p className="text-sm">
          Scan this with Authy, Google Authenticator, 1Password or any authenticator app, then enter the 6-digit code it shows.
        </p>
        <div className="w-fit rounded bg-white p-3">
          <QRCodeSVG value={setup.uri} size={176} />
        </div>
        <p className="text-xs text-zinc-500">
          Can&apos;t scan? Enter this key by hand: <code className="select-all break-all text-zinc-800">{secretFromUri(setup.uri)}</code>
        </p>
        <div>
          <p className="mb-1 text-sm font-medium">Backup codes</p>
          <p className="mb-1 text-xs text-zinc-500">Save these somewhere safe. Each one works once if you lose your phone.</p>
          <ul className="grid grid-cols-2 gap-1 rounded border border-zinc-200 p-2 font-mono text-xs">
            {setup.backupCodes.map((c) => (
              <li key={c} className="select-all">{c}</li>
            ))}
          </ul>
        </div>
        <form onSubmit={confirm} className="space-y-2">
          <label htmlFor="totpCode" className="text-sm font-medium">Code from the app</label>
          <Input id="totpCode" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || !code.trim()}>Turn on</Button>
            <Button type="button" variant="ghost" onClick={() => { setSetup(null); setError(null); }}>Cancel</Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <form onSubmit={enabled ? disable : start} className="max-w-sm space-y-3">
      <p className="text-sm">
        {enabled
          ? "Two-factor sign-in is on. Signing in with a password also asks for a code from your authenticator app."
          : "Ask for a code from an authenticator app (Authy, Google Authenticator, 1Password…) when signing in with a password."}
      </p>
      <div className="space-y-1">
        <label htmlFor="twoFactorPassword" className="text-sm font-medium">Your password</label>
        <Input id="twoFactorPassword" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Button type="submit" variant={enabled ? "outline" : "default"} disabled={busy || !password}>
        {enabled ? "Turn off two-factor" : "Set up two-factor"}
      </Button>
    </form>
  );
}

export function PasskeysPanel() {
  // The list refreshes by itself after a passkey is added or removed.
  const { data: passkeys } = authClient.useListPasskeys();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await authClient.passkey.addPasskey({ name: name.trim() || undefined });
    setBusy(false);
    if (error) return void toast.error(error.message ?? "Could not add the passkey");
    setName("");
    toast.success("Passkey added");
  }

  async function remove(id: string) {
    const { error } = await authClient.passkey.deletePasskey({ id });
    if (error) toast.error(error.message ?? "Could not remove the passkey");
  }

  return (
    <div className="max-w-sm space-y-3">
      <p className="text-sm">Sign in with your fingerprint, face, screen lock or a security key instead of a password.</p>
      {passkeys && passkeys.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200 text-sm">
          {passkeys.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span>
                {p.name || "Passkey"}
                {p.createdAt && <span className="ml-2 text-xs text-zinc-500">added <LocalTime iso={p.createdAt} format="date" /></span>}
              </span>
              <Button type="button" variant="ghost" size="sm" aria-label={`Remove passkey ${p.name || ""}`.trim()} onClick={() => remove(p.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input aria-label="Passkey name" placeholder="Name, e.g. Laptop" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <Button type="submit" disabled={busy}>Add passkey</Button>
      </form>
    </div>
  );
}
