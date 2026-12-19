"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/server/action-result";
import type { NotifyPrefs, NtfyPriorities } from "@/db/schema";
import { sendTestNtfy, updateMyNotifyPrefs } from "@/server/services/settings";
import { requireActor } from "@/server/session";

export async function saveNotifyAction(input: { ntfyEnabled: boolean; prefs: NotifyPrefs; priorities: NtfyPriorities }): Promise<ActionResult<void>> {
  const actor = await requireActor();
  try {
    await updateMyNotifyPrefs(actor, input);
    revalidatePath("/settings");
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}

export async function sendTestPushAction(): Promise<ActionResult<void>> {
  const actor = await requireActor();
  const res = await sendTestNtfy(actor);
  return res.ok ? { ok: true, data: undefined } : { ok: false, error: res.error };
}
