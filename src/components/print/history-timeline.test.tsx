// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { HistoryItemDTO } from "@/server/services/comments";
import { HistoryTimeline } from "./history-timeline";

afterEach(cleanup);

const item = (over: Partial<HistoryItemDTO>): HistoryItemDTO => ({
  id: "e1",
  type: "updated",
  actorName: "Dad",
  createdAt: "2026-12-18T17:30:00.000Z",
  diff: [],
  meta: {},
  summary: 'Dad edited "Hook"',
  ...over,
});
const ctx = { columns: [], printers: {}, labels: {} };

describe("HistoryTimeline", () => {
  it("shows the summary and each diff line", () => {
    render(
      <HistoryTimeline
        items={[
          item({
            diff: [
              { field: "color", from: "black", to: "red" },
              { field: "quantity", from: 1, to: 3 },
            ],
          }),
        ]}
        ctx={ctx}
      />,
    );
    expect(screen.getByText('Dad edited "Hook"')).toBeInTheDocument();
    expect(screen.getByText("Color: black → red")).toBeInTheDocument();
    expect(screen.getByText("Quantity: 1 → 3")).toBeInTheDocument();
  });

  it("shows moves and needs-info notes", () => {
    render(
      <HistoryTimeline
        items={[
          item({ id: "a", type: "moved", summary: 'Matt moved "Hook" to Printing', diff: [{ field: "column", from: "Backlog", to: "Printing" }] }),
          item({ id: "b", type: "needs_info_set", summary: 'Matt needs info on "Hook": Which side?', meta: { note: "Which side?" } }),
        ]}
        ctx={ctx}
      />,
    );
    expect(screen.getByText("Moved: Backlog → Printing")).toBeInTheDocument();
    expect(screen.getByText(/Which side\?/)).toBeInTheDocument();
  });

  it("labels system actions and renders a time element", () => {
    render(<HistoryTimeline items={[item({ actorName: null, type: "archived", summary: '"Hook" was archived automatically' })]} ctx={ctx} />);
    expect(screen.getByText(/archived automatically/)).toBeInTheDocument();
    expect(document.querySelector("time")?.getAttribute("datetime")).toBe("2026-12-18T17:30:00.000Z");
  });

  it("shows an empty state", () => {
    render(<HistoryTimeline items={[]} ctx={ctx} />);
    expect(screen.getByText(/no history/i)).toBeInTheDocument();
  });
});
