"use server";

import { headers } from "next/headers";
import { type ActionResult } from "@/server/action-result";
import { MIN_PASSWORD_LENGTH, auth } from "@/lib/auth";
import { clearMustChangePassword } from "@/server/services/users";
import { requireActor } from "@/server/session";

/**
 * Replaces the temporary password an admin chose. Other sessions need no revoking: setting the
 * temporary password already signed everything out. (Revoking here also drops the current session
 * cookie mid-request, which bounces the person back to /login.)
 */
export async function replaceTemporaryPasswordAction(input: { current: string; next: string }): Promise<ActionResult<void>> {
  const actor = await requireActor({ allowTemporaryPassword: true });
  if (!actor.mustChangePassword) return { ok: false, error: "Your password is already set." };
  if (input.next.length < MIN_PASSWORD_LENGTH) return { ok: false, error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  if (input.next.length > 128) return { ok: false, error: "Password must be at most 128 characters" };
  if (input.next === input.current) return { ok: false, error: "Pick a password different from the temporary one" };
  try {
    await auth.api.changePassword({
      headers: await headers(),
      body: { currentPassword: input.current, newPassword: input.next, revokeOtherSessions: false },
    });
  } catch {
    return { ok: false, error: "The temporary password is wrong." };
  }
  await clearMustChangePassword(actor.id);
  return { ok: true, data: undefined };
}
