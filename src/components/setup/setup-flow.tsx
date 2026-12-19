"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { replaceTemporaryPasswordAction } from "@/app/setup/actions";
import { Logo } from "@/components/logo";
import { PasskeysPanel, TwoFactorPanel } from "@/components/settings/security-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MIN = 12;

function PasswordStep({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < MIN) return setError(`Password must be at least ${MIN} characters`);
    if (next !== again) return setError("The new passwords do not match");
    setBusy(true);
    const res = await replaceTemporaryPasswordAction({ current, next });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="tempPassword" className="text-sm font-medium">Temporary password</label>
        <Input id="tempPassword" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </div>
      <div className="space-y-1">
        <label htmlFor="setupNewPassword" className="text-sm font-medium">New password</label>
        <Input id="setupNewPassword" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <p className="text-xs text-zinc-500">At least {MIN} characters.</p>
      </div>
      <div className="space-y-1">
        <label htmlFor="setupAgainPassword" className="text-sm font-medium">New password again</label>
        <Input id="setupAgainPassword" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy || !current || !next || !again}>
        {busy ? "Saving…" : "Save password"}
      </Button>
    </form>
  );
}

export function SetupFlow({ name, passwordPending }: { name: string; passwordPending: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<"password" | "security">(passwordPending ? "password" : "security");

  return (
    <div className="w-full max-w-md space-y-5 rounded-xl border border-zinc-300 bg-card p-7 shadow-[0_2px_0_var(--color-zinc-300)]">
      <div className="flex items-center gap-3">
        <Logo className="size-11" />
        <div>
          <h1 className="text-xl font-semibold">{step === "password" ? "Choose your password" : "Secure your account"}</h1>
          <p className="text-sm text-zinc-500">
            {step === "password"
              ? `${name ? `Welcome, ${name}. ` : ""}An admin gave you a temporary password. Replace it with your own.`
              : "Your password is saved. Add a passkey or two-factor sign-in now, or do it later under Settings."}
          </p>
        </div>
      </div>

      {step === "password" ? (
        <PasswordStep onDone={() => setStep("security")} />
      ) : (
        <div className="space-y-6">
          <section className="space-y-2" aria-labelledby="setup-passkey-h">
            <h2 id="setup-passkey-h" className="text-base font-semibold">Passkey</h2>
            <PasskeysPanel />
          </section>
          <section className="space-y-2" aria-labelledby="setup-2fa-h">
            <h2 id="setup-2fa-h" className="text-base font-semibold">Two-factor sign-in</h2>
            <TwoFactorPanel initialEnabled={false} />
          </section>
          <Button
            className="w-full"
            onClick={() => {
              router.replace("/");
              router.refresh();
            }}
          >
            Continue to the board
          </Button>
        </div>
      )}
    </div>
  );
}
