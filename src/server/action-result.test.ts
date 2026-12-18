import { describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, PayloadTooLargeError, ValidationError } from "./authz";
import { toActionError, toHttpError } from "./action-result";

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

describe("toHttpError", () => {
  it("maps service errors to HTTP statuses", () => {
    expect(toHttpError(new ForbiddenError())).toEqual({ status: 403, message: expect.any(String) });
    expect(toHttpError(new NotFoundError()).status).toBe(404);
    expect(toHttpError(new ValidationError("Bad file")).status).toBe(400);
    expect(toHttpError(new ValidationError("Bad file")).message).toBe("Bad file");
    expect(toHttpError(new PayloadTooLargeError()).status).toBe(413);
  });
  it("hides unexpected errors behind a 500", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toHttpError(new Error("secret"))).toEqual({ status: 500, message: "Something went wrong." });
    spy.mockRestore();
  });
});
