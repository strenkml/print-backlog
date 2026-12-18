import { describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "./authz";
import { toActionError } from "./action-result";

describe("toActionError", () => {
  it("maps known service errors to user-facing messages", () => {
    expect(toActionError(new ForbiddenError())).toMatch(/permission/i);
    expect(toActionError(new NotFoundError())).toMatch(/no longer exists|not found/i);
    expect(toActionError(new ValidationError("Title is required"))).toBe("Title is required");
  });
  it("hides unexpected errors behind a generic message and logs them", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toActionError(new Error("select * from secrets"))).toBe("Something went wrong. Try again.");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
