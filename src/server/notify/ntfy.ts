import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, user } from "@/db/schema";
import type { NtfyMessage } from "./types";

const TIMEOUT_MS = 3000;

/**
 * Pushes one message to a user's ntfy topic. Never throws and gives up after 3 s.
 * Server and token come from app settings, falling back to NTFY_SERVER_URL / NTFY_TOKEN.
 * Publishes as JSON so non-ASCII titles are safe (HTTP headers are not).
 */
export async function sendNtfy(userId: string, msg: NtfyMessage): Promise<void> {
  try {
    const [row] = await db.select({ topic: user.ntfyTopic }).from(user).where(eq(user.id, userId));
    const [settings] = await db.select().from(appSettings);
    const server = (settings?.ntfyServerUrl || process.env.NTFY_SERVER_URL || "").trim().replace(/\/+$/, "");
    const token = settings?.ntfyToken || process.env.NTFY_TOKEN || "";
    if (!row?.topic || !server) return;
    if (!/^https?:\/\//i.test(server)) {
      console.warn("ntfy: server URL must start with http:// or https://");
      return;
    }
    const res = await fetch(`${server}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        topic: row.topic,
        title: msg.title,
        message: msg.body,
        click: msg.click,
        tags: msg.tags,
        priority: msg.priority,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.warn(`ntfy: server answered ${res.status}`);
  } catch (e) {
    console.warn("ntfy: delivery failed:", e instanceof Error ? e.message : e);
  }
}
