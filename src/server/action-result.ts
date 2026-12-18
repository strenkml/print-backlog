import { ForbiddenError, NotFoundError, PayloadTooLargeError, ValidationError } from "./authz";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Maps a thrown service error to a message that is safe to show the user. */
export function toActionError(e: unknown): string {
  if (e instanceof ForbiddenError) return "You don't have permission to do that.";
  if (e instanceof NotFoundError) return "That print no longer exists.";
  if (e instanceof ValidationError) return e.message;
  console.error("action failed", e);
  return "Something went wrong. Try again.";
}

/** Maps a thrown service error to an HTTP status and a message that is safe to send. */
export function toHttpError(e: unknown): { status: number; message: string } {
  if (e instanceof ForbiddenError) return { status: 403, message: "You don't have permission to do that." };
  if (e instanceof NotFoundError) return { status: 404, message: "Not found." };
  if (e instanceof PayloadTooLargeError) return { status: 413, message: e.message };
  if (e instanceof ValidationError) return { status: 400, message: e.message };
  console.error("request failed", e);
  return { status: 500, message: "Something went wrong." };
}
