import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { type NotifyPrefs, type NtfyPriorities, appSettings, user } from "@/db/schema";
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

/** The ntfy server people subscribe through, or null if none is set. Not secret; any signed-in user may read it. */
export async function getNtfyServerUrl(): Promise<string | null> {
  const [row] = await db.select({ url: appSettings.ntfyServerUrl }).from(appSettings);
  return (row?.url || process.env.NTFY_SERVER_URL || "").trim().replace(/\/+$/, "") || null;
}

export type NotifySettingsDTO = { ntfyTopic: string | null; prefs: NotifyPrefs; priorities: NtfyPriorities };

export async function getMyNotifySettings(actor: Actor): Promise<NotifySettingsDTO> {
  const [row] = await db
    .select({ topic: user.ntfyTopic, prefs: user.notifyPrefs, priorities: user.ntfyPriorities })
    .from(user)
    .where(eq(user.id, actor.id));
  return { ntfyTopic: row?.topic ?? null, prefs: row?.prefs ?? {}, priorities: row?.priorities ?? {} };
}

/** `print-backlog-{username}-{random}`: the random part makes the topic unguessable. */
export function generateNtfyTopic(username: string | null): string {
  const name = (username ?? "user").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "user";
  return `print-backlog-${name}-${randomBytes(8).toString("hex")}`;
}

/**
 * Turning push on gives the user a generated topic (an existing one is kept, so the phone stays
 * subscribed); turning it off clears it.
 */
export async function updateMyNotifyPrefs(
  actor: Actor,
  input: { ntfyEnabled: boolean; prefs: NotifyPrefs; priorities?: NtfyPriorities },
): Promise<void> {
  const prefs: NotifyPrefs = {};
  for (const type of NOTIFY_EVENT_TYPES) {
    const v = input.prefs[type];
    if (typeof v === "boolean") prefs[type] = v;
  }
  const [row] = await db.select({ topic: user.ntfyTopic, username: user.username }).from(user).where(eq(user.id, actor.id));
  const topic = input.ntfyEnabled ? (row?.topic ?? generateNtfyTopic(row?.username ?? null)) : null;
  // Only known events with a whole number from 1 to 5 are kept. Omitted `priorities` leaves the stored choices alone.
  const set: Partial<typeof user.$inferInsert> = { ntfyTopic: topic, notifyPrefs: prefs };
  if (input.priorities) {
    const priorities: NtfyPriorities = {};
    for (const type of NOTIFY_EVENT_TYPES) {
      const v = input.priorities[type];
      if (v === 1 || v === 2 || v === 3 || v === 4 || v === 5) priorities[type] = v;
    }
    set.ntfyPriorities = priorities;
  }
  await db.update(user).set(set).where(eq(user.id, actor.id));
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
