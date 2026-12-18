import { AppSettingsForm } from "@/components/admin/app-settings-form";
import { getAppSettings } from "@/server/services/settings";
import { requireActor } from "@/server/session";

export default async function AppSettingsPage() {
  const actor = await requireActor();
  const settings = await getAppSettings(actor);
  return <AppSettingsForm key={`${settings.archiveAfterDays}:${settings.ntfyServerUrl}:${settings.hasNtfyToken}`} settings={settings} />;
}
