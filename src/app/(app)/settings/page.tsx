import { NotifyForm } from "@/components/settings/notify-form";
import { PasswordForm } from "@/components/settings/password-form";
import { getMyNotifySettings } from "@/server/services/settings";
import { requireActor } from "@/server/session";

export default async function SettingsPage() {
  const actor = await requireActor();
  const notify = await getMyNotifySettings(actor);
  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <section className="space-y-3" aria-labelledby="notify-h">
        <h2 id="notify-h" className="text-lg font-semibold">Notifications</h2>
        <NotifyForm key={`${notify.ntfyTopic}:${JSON.stringify(notify.prefs)}`} initialTopic={notify.ntfyTopic} initialPrefs={notify.prefs} />
      </section>
      <section className="space-y-3" aria-labelledby="password-h">
        <h2 id="password-h" className="text-lg font-semibold">Password</h2>
        <PasswordForm />
      </section>
    </div>
  );
}
