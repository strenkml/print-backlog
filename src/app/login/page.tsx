"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Logo } from "@/components/logo";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";

const inputClass =
  "mt-1 w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2.5 font-normal focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40";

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
    <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-xl border border-zinc-300 bg-card p-7 shadow-[0_2px_0_var(--color-zinc-300)]">
      <div className="flex flex-col items-center gap-2 pb-2 text-center">
        <Logo className="size-14 drop-shadow-sm" />
        <h1 className="text-2xl font-semibold tracking-tight">Print Backlog</h1>
        <p className="text-sm text-zinc-500">Sign in to see the print queue</p>
      </div>
      <label className="block text-sm font-medium">
        Username
        <input name="username" autoComplete="username" required className={inputClass} />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded-lg bg-primary px-3 py-2.5 font-medium text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-60">
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" disabled={busy} onClick={onPasskey} className="w-full rounded-lg border border-zinc-300 px-3 py-2.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-60">
        Sign in with a passkey
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center plate-grid bg-zinc-50 p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
