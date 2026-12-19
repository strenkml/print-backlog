import { type SQL, eq, or } from "drizzle-orm";
import { prints } from "@/db/schema";

export type Permissions = {
  canCreate: boolean;
  canEditOwn: boolean;
  canDeleteOwn: boolean;
  canMove: boolean;
  canComment: boolean;
  canViewAll: boolean;
};

export type Actor = {
  id: string;
  /** Display name; absent for actors built by hand in tests. */
  name?: string;
  role: "admin" | "member";
  permissions: Permissions;
  /** Signed in with a password an admin chose; must set their own before using the app. */
  mustChangePassword?: boolean;
};

export type Action = "create" | "edit" | "delete" | "move" | "comment" | "view" | "admin";

export const DEFAULT_MEMBER_PERMISSIONS: Permissions = {
  canCreate: true,
  canEditOwn: true,
  canDeleteOwn: true,
  canMove: false,
  canComment: true,
  canViewAll: false,
};

/** Resource is missing or not visible to the caller. Maps to HTTP 404. */
export class NotFoundError extends Error {
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Caller can see the resource but may not perform the action. Maps to HTTP 403. */
export class ForbiddenError extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Single source of truth for permission checks. Admins bypass every flag.
 * Members act on their own prints; `canViewAll` widens view/comment/move but never edit/delete.
 */
export function can(actor: Actor, action: Action, print?: { requesterId: string }): boolean {
  if (actor.role === "admin") return true;
  const p = actor.permissions;
  const isOwn = print ? print.requesterId === actor.id : true;
  const canSee = isOwn || p.canViewAll;

  switch (action) {
    case "create":
      return p.canCreate;
    case "view":
      return canSee;
    case "edit":
      return isOwn && p.canEditOwn;
    case "delete":
      return isOwn && p.canDeleteOwn;
    case "comment":
      return p.canComment && canSee;
    case "move":
      return p.canMove && canSee;
    case "admin":
      return false;
  }
}

/** Row filter for print queries. `undefined` means unrestricted. Callers still filter soft-deletes. */
export function visiblePrintsWhere(actor: Actor): SQL | undefined {
  if (actor.role === "admin") return undefined;
  // Drafts belong to their owner alone, even for members who can view everything else.
  const noOthersDrafts = or(eq(prints.isDraft, false), eq(prints.requesterId, actor.id));
  if (actor.permissions.canViewAll) return noOthersDrafts;
  return eq(prints.requesterId, actor.id);
}

/** Input rejected by a service (bad value, rule violation). Maps to HTTP 400/422. */
export class ValidationError extends Error {
  constructor(message = "Invalid input") {
    super(message);
    this.name = "ValidationError";
  }
}

/** Upload bigger than the allowed size. Maps to HTTP 413. */
export class PayloadTooLargeError extends Error {
  constructor(message = "That file is too large") {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}
