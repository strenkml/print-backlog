import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { NotifyForm } from "@/components/settings/notify-form";
import { PasskeysPanel, TwoFactorPanel } from "@/components/settings/security-panel";
import { PasswordForm } from "@/components/settings/password-form";
import { NtfyHelp } from "@/components/settings/ntfy-help";
import { getMyNotifySettings, getNtfyServerUrl } from "@/server/services/settings";
import { requireActor } from "@/server/session";

export default async function SettingsPage() {
  const actor = await requireActor();
  const [notify, ntfyServer] = await Promise.all([getMyNotifySettings(actor), getNtfyServerUrl()]);
  const [me] = await db.select({ twoFactorEnabled: user.twoFactorEnabled }).from(user).where(eq(user.id, actor.id));
  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <section className="space-y-3" aria-labelledby="notify-h">
        <h2 id="notify-h" className="text-lg font-semibold">Notifications</h2>
        <NotifyForm key={`${notify.ntfyTopic}:${JSON.stringify(notify.prefs)}:${JSON.stringify(notify.priorities)}`} initialTopic={notify.ntfyTopic} initialPrefs={notify.prefs} initialPriorities={notify.priorities} role={actor.role} />
        <NtfyHelp server={ntfyServer} />
      </section>
      <section className="space-y-3" aria-labelledby="password-h">
        <h2 id="password-h" className="text-lg font-semibold">Password</h2>
        <PasswordForm />
      </section>
      <section className="space-y-3" aria-labelledby="twofactor-h">
        <h2 id="twofactor-h" className="text-lg font-semibold">Two-factor sign-in</h2>
        <TwoFactorPanel initialEnabled={Boolean(me?.twoFactorEnabled)} />
      </section>
      <section className="space-y-3" aria-labelledby="passkeys-h">
        <h2 id="passkeys-h" className="text-lg font-semibold">Passkeys</h2>
        <PasskeysPanel />
      </section>
    </div>
  );
}
