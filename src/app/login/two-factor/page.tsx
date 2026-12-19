"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";

function TwoFactorForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const code = String(form.get("code")).replace(/\s/g, "");
    const trustDevice = form.get("trust") === "on";
    const { error } = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice });
    setBusy(false);
    if (error) {
      setError(error.status === 429 ? "Too many attempts. Wait a minute." : "That code did not work.");
      return;
    }
    router.replace(safeNext(params.get("next")));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-lg border border-zinc-200 bg-card p-6 shadow-sm">
      <h1 className="text-xl font-semibold">Two-factor sign-in</h1>
      <label className="block text-sm">
        {useBackup ? "Backup code" : "Code from your authenticator app"}
        <input
          key={String(useBackup)}
          name="code"
          autoFocus
          required
          autoComplete="one-time-code"
          inputMode={useBackup ? "text" : "numeric"}
          className="mt-1 w-full rounded border border-zinc-300 bg-transparent px-3 py-2"
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="trust" /> Trust this device for 30 days
      </label>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-60">
        {busy ? "Checking…" : "Verify"}
      </button>
      <button type="button" className="text-sm text-zinc-500 underline" onClick={() => { setUseBackup((v) => !v); setError(null); }}>
        {useBackup ? "Use an authenticator code instead" : "Use a backup code instead"}
      </button>
    </form>
  );
}

export default function TwoFactorPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
      <Suspense>
        <TwoFactorForm />
      </Suspense>
    </main>
  );
}
