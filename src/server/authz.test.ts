import { describe, expect, it } from "vitest";
import {
  type Actor,
  type Permissions,
  DEFAULT_MEMBER_PERMISSIONS,
  ForbiddenError,
  NotFoundError,
  can,
  visiblePrintsWhere,
} from "./authz";

const member = (over: Partial<Permissions> = {}, id = "dad"): Actor => ({
  id,
  role: "member",
  permissions: { ...DEFAULT_MEMBER_PERMISSIONS, ...over },
});
const admin: Actor = {
  id: "matt",
  role: "admin",
  permissions: { ...DEFAULT_MEMBER_PERMISSIONS, canMove: false },
};
const own = { requesterId: "dad" };
const others = { requesterId: "someone-else" };

describe("default member permissions", () => {
  it("allows everything except move and view-all", () => {
    expect(DEFAULT_MEMBER_PERMISSIONS).toEqual({
      canCreate: true,
      canEditOwn: true,
      canDeleteOwn: true,
      canMove: false,
      canComment: true,
      canViewAll: false,
    });
  });
});

describe("admin", () => {
  it.each(["create", "edit", "delete", "move", "comment", "view", "admin"] as const)(
    "can %s any print regardless of stored permission flags",
    (action) => {
      expect(can(admin, action, others)).toBe(true);
    },
  );
});

describe("member with defaults", () => {
  const m = member();
  it("can create, edit, delete and comment on own print", () => {
    expect(can(m, "create")).toBe(true);
    expect(can(m, "edit", own)).toBe(true);
    expect(can(m, "delete", own)).toBe(true);
    expect(can(m, "comment", own)).toBe(true);
    expect(can(m, "view", own)).toBe(true);
  });
  it("cannot move even own prints", () => {
    expect(can(m, "move", own)).toBe(false);
  });
  it("cannot view, edit, delete, comment on or move others' prints", () => {
    for (const a of ["view", "edit", "delete", "comment", "move"] as const) {
      expect(can(m, a, others)).toBe(false);
    }
  });
  it("is never an admin", () => {
    expect(can(m, "admin")).toBe(false);
  });
});

describe("member with custom flags", () => {
  it("canMove allows moving own prints only", () => {
    const m = member({ canMove: true });
    expect(can(m, "move", own)).toBe(true);
    expect(can(m, "move", others)).toBe(false);
  });
  it("canViewAll allows viewing, commenting and moving (if canMove) but never editing or deleting others'", () => {
    const m = member({ canViewAll: true, canMove: true });
    expect(can(m, "view", others)).toBe(true);
    expect(can(m, "comment", others)).toBe(true);
    expect(can(m, "move", others)).toBe(true);
    expect(can(m, "edit", others)).toBe(false);
    expect(can(m, "delete", others)).toBe(false);
  });
  it("each own-print flag is honoured independently", () => {
    expect(can(member({ canCreate: false }), "create")).toBe(false);
    expect(can(member({ canEditOwn: false }), "edit", own)).toBe(false);
    expect(can(member({ canDeleteOwn: false }), "delete", own)).toBe(false);
    expect(can(member({ canComment: false }), "comment", own)).toBe(false);
  });
});

describe("visiblePrintsWhere", () => {
  it("is undefined (no restriction) for admin", () => {
    expect(visiblePrintsWhere(admin)).toBeUndefined();
  });
  it("still hides other people's drafts from a canViewAll member", () => {
    expect(visiblePrintsWhere(member({ canViewAll: true }))).toBeDefined();
  });
  it("is a restriction for a default member", () => {
    expect(visiblePrintsWhere(member())).toBeDefined();
  });
});

describe("errors", () => {
  it("are distinguishable Error subclasses", () => {
    expect(new NotFoundError()).toBeInstanceOf(Error);
    expect(new ForbiddenError()).toBeInstanceOf(Error);
    expect(new NotFoundError()).not.toBeInstanceOf(ForbiddenError);
  });
});
