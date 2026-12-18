"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

const MIN = 12;

export function PasswordForm() {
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
    const { error: err } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setBusy(false);
    if (err) return setError(err.message ?? "Could not change the password");
    setCurrent("");
    setNext("");
    setAgain("");
    toast.success("Password changed. Other devices were signed out.");
  }

  return (
    <form onSubmit={submit} className="max-w-sm space-y-3">
      <div className="space-y-1">
        <label htmlFor="currentPassword" className="text-sm font-medium">Current password</label>
        <Input id="currentPassword" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      </div>
      <div className="space-y-1">
        <label htmlFor="newPassword" className="text-sm font-medium">New password</label>
        <Input id="newPassword" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </div>
      <div className="space-y-1">
        <label htmlFor="againPassword" className="text-sm font-medium">New password again</label>
        <Input id="againPassword" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Button type="submit" disabled={busy || !current || !next || !again}>Change password</Button>
    </form>
  );
}
