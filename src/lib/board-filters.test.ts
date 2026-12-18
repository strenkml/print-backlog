import { describe, expect, it } from "vitest";
import { boardFiltersToQuery, parseBoardFilters } from "./board-filters";

const UUID = "5f1c3a52-8f0e-4c1b-9a41-0d3b6a7f2e10";

describe("parseBoardFilters", () => {
  it("reads every supported param", () => {
    expect(
      parseBoardFilters({
        q: " hook ",
        requester: "user_1",
        material: "petg",
        printer: UUID,
        label: UUID,
        priority: "urgent",
        needsInfo: "1",
      }),
    ).toEqual({
      q: "hook",
      requesterId: "user_1",
      material: "petg",
      printerId: UUID,
      labelId: UUID,
      priority: "urgent",
      needsInfo: true,
    });
  });
  it("ignores unknown values and empty strings", () => {
    expect(
      parseBoardFilters({ q: "  ", material: "wood", priority: "asap", printer: "nope", label: "x", needsInfo: "maybe" }),
    ).toEqual({});
  });
  it("takes the first value of a repeated param", () => {
    expect(parseBoardFilters({ material: ["pla", "abs"] })).toEqual({ material: "pla" });
  });
  it("caps the search length", () => {
    expect(parseBoardFilters({ q: "x".repeat(500) }).q).toHaveLength(100);
  });
});

describe("boardFiltersToQuery", () => {
  it("round-trips through parse", () => {
    const f = { q: "hook", material: "pla" as const, needsInfo: true };
    const qs = boardFiltersToQuery(f);
    expect(parseBoardFilters(Object.fromEntries(new URLSearchParams(qs)))).toEqual(f);
  });
  it("is empty for no filters", () => {
    expect(boardFiltersToQuery({})).toBe("");
  });
});
