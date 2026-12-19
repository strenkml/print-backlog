"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const { error } = await authClient.signIn.username({
      username: String(form.get("username")),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (error) {
      setError(error.status === 429 ? "Too many attempts. Wait a minute." : "Wrong username or password.");
      return;
    }
    router.replace(safeNext(params.get("next")));
    router.refresh();
  }

  async function onPasskey() {
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.passkey();
    setBusy(false);
    if (error) {
      setError(error.message ?? "Passkey sign-in failed.");
      return;
    }
    router.replace(safeNext(params.get("next")));
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-lg border border-zinc-200 bg-card p-6 shadow-sm">
      <h1 className="text-xl font-semibold">Print Backlog</h1>
      <label className="block text-sm">
        Username
        <input name="username" autoComplete="username" required className="mt-1 w-full rounded border border-zinc-300 px-3 py-2" />
      </label>
      <label className="block text-sm">
        Password
        <input name="password" type="password" autoComplete="current-password" required className="mt-1 w-full rounded border border-zinc-300 px-3 py-2" />
      </label>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-60">
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" disabled={busy} onClick={onPasskey} className="w-full rounded border border-zinc-300 px-3 py-2 text-sm disabled:opacity-60">
        Sign in with a passkey
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
