import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Actor } from "@/server/authz";
import { loadActor } from "@/server/services/users";

export async function actorFromHeaders(h: Headers): Promise<Actor | null> {
  const s = await auth.api.getSession({ headers: h });
  if (!s) return null;
  return loadActor(s.user.id);
}

/** Current actor, or null if signed out, banned or deleted. */
export async function getActor(): Promise<Actor | null> {
  return actorFromHeaders(await headers());
}

/**
 * For pages and actions: redirects to /login when there is no valid session, and to /setup while
 * the person is still on a temporary password. Only the setup page passes `allowTemporaryPassword`.
 */
export async function requireActor(opts: { allowTemporaryPassword?: boolean } = {}): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  if (actor.mustChangePassword && !opts.allowTemporaryPassword) redirect("/setup");
  return actor;
}
