import { ForbiddenError, NotFoundError, ValidationError } from "./authz";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Maps a thrown service error to a message that is safe to show the user. */
export function toActionError(e: unknown): string {
  if (e instanceof ForbiddenError) return "You don't have permission to do that.";
  if (e instanceof NotFoundError) return "That print no longer exists.";
  if (e instanceof ValidationError) return e.message;
  console.error("action failed", e);
  return "Something went wrong. Try again.";
}
