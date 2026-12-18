import { eq } from "drizzle-orm";
import { db } from "@/db";
import { type NotifyPrefs, appSettings, user } from "@/db/schema";
import { NOTIFY_EVENT_TYPES } from "@/lib/notify-events";
import { type Actor, ForbiddenError, ValidationError, can } from "@/server/authz";
import { type NtfyResult, pushNtfy } from "@/server/notify/ntfy";

function requireAdmin(actor: Actor) {
  if (!can(actor, "admin")) throw new ForbiddenError();
}

export type AppSettingsDTO = { archiveAfterDays: number; ntfyServerUrl: string | null; hasNtfyToken: boolean };

/** The token is write-only: callers learn only whether one is stored. */
export async function getAppSettings(actor: Actor): Promise<AppSettingsDTO> {
  requireAdmin(actor);
  const [row] = await db.select().from(appSettings);
  return { archiveAfterDays: row?.archiveAfterDays ?? 14, ntfyServerUrl: row?.ntfyServerUrl ?? null, hasNtfyToken: Boolean(row?.ntfyToken) };
}

/** `ntfyToken` undefined keeps the stored token; null or blank clears it. */
export async function updateAppSettings(
  actor: Actor,
  input: { archiveAfterDays: number; ntfyServerUrl: string | null; ntfyToken?: string | null },
): Promise<void> {
  requireAdmin(actor);
  const days = input.archiveAfterDays;
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    throw new ValidationError("Archive after must be a whole number of days from 1 to 3650");
  }
  const server = input.ntfyServerUrl?.trim().replace(/\/+$/, "") || null;
  if (server && !/^https?:\/\/[^\s]+$/i.test(server)) {
    throw new ValidationError("The ntfy server must be a full link starting with http:// or https://");
  }
  const set: Partial<typeof appSettings.$inferInsert> = { archiveAfterDays: days, ntfyServerUrl: server };
  if (input.ntfyToken !== undefined) set.ntfyToken = input.ntfyToken?.trim() || null;
  await db.insert(appSettings).values({ id: 1, ...set }).onConflictDoUpdate({ target: appSettings.id, set });
}

export type NotifySettingsDTO = { ntfyTopic: string | null; prefs: NotifyPrefs };

export async function getMyNotifySettings(actor: Actor): Promise<NotifySettingsDTO> {
  const [row] = await db.select({ topic: user.ntfyTopic, prefs: user.notifyPrefs }).from(user).where(eq(user.id, actor.id));
  return { ntfyTopic: row?.topic ?? null, prefs: row?.prefs ?? {} };
}

export async function updateMyNotifyPrefs(actor: Actor, input: { ntfyTopic: string | null; prefs: NotifyPrefs }): Promise<void> {
  const topic = input.ntfyTopic?.trim() || null;
  if (topic && !/^[A-Za-z0-9_-]{1,64}$/.test(topic)) {
    throw new ValidationError("Topic can use letters, digits, - and _ (up to 64 characters)");
  }
  const prefs: NotifyPrefs = {};
  for (const type of NOTIFY_EVENT_TYPES) {
    const v = input.prefs[type];
    if (typeof v === "boolean") prefs[type] = v;
  }
  await db.update(user).set({ ntfyTopic: topic, notifyPrefs: prefs }).where(eq(user.id, actor.id));
}

/** Sends a push to the caller's own topic so they can check it works. */
export async function sendTestNtfy(actor: Actor): Promise<NtfyResult> {
  const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/+$/, "");
  return pushNtfy(actor.id, {
    title: "Print Backlog test",
    body: "If you can read this, push notifications work.",
    click: base || "/",
    tags: ["white_check_mark"],
  });
}
