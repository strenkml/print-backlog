// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardCard } from "@/server/services/types";
import { PrintCard } from "./card";

afterEach(cleanup);

const base: BoardCard = {
  id: "p1",
  title: "Phone stand",
  material: "petg",
  materialOther: null,
  color: "red",
  colorAnyOk: false,
  quantity: 1,
  priority: "normal",
  needBy: null,
  columnId: "c1",
  position: "a0",
  requesterId: "u1",
  requesterName: "Dad",
  printerId: null,
  estMinutes: null,
  estGrams: null,
  needsInfo: false,
  labelIds: [],
  rowQty: 0,
  rowPrinted: 0,
  thumbnailId: null,
  archivedAt: null,
};
const columns = [
  { id: "c1", name: "Backlog" },
  { id: "c2", name: "Ready" },
];
const render_ = (over: Partial<BoardCard> = {}, props: Partial<React.ComponentProps<typeof PrintCard>> = {}) =>
  render(
    <PrintCard
      card={{ ...base, ...over }}
      showRequester={false}
      canMove={false}
      columns={columns}
      isDone={false}
      today="2026-12-18"
      labelsById={{}}
      onMove={() => {}}
      {...props}
    />,
  );

describe("PrintCard", () => {
  it("links the title to the print page", () => {
    render_();
    expect(screen.getByRole("link", { name: /phone stand/i })).toHaveAttribute("href", "/prints/p1");
  });

  it("shows material and color", () => {
    render_();
    expect(screen.getByText("PETG")).toBeInTheDocument();
    expect(screen.getByText(/red/)).toBeInTheDocument();
  });

  it("shows other material text and 'any color' when the color is flexible", () => {
    render_({ material: "other", materialOther: "Nylon", color: null, colorAnyOk: true });
    expect(screen.getByText("Nylon")).toBeInTheDocument();
    expect(screen.getByText(/any color/i)).toBeInTheDocument();
  });

  it("shows 3/5 progress for table rows summing to 5 with 3 printed", () => {
    render_({ rowQty: 5, rowPrinted: 3, quantity: 1 });
    expect(screen.getByText("3/5")).toBeInTheDocument();
  });

  it("shows ×4 for a plain quantity and nothing for 1", () => {
    const { unmount } = render_({ quantity: 4 });
    expect(screen.getByText("×4")).toBeInTheDocument();
    unmount();
    render_({ quantity: 1 });
    expect(screen.queryByText(/×/)).toBeNull();
  });

  it("shows an urgent badge but no badge for normal priority", () => {
    const { unmount } = render_({ priority: "urgent" });
    expect(screen.getByText("Urgent")).toBeInTheDocument();
    unmount();
    render_({ priority: "normal" });
    expect(screen.queryByText("Normal")).toBeNull();
  });

  it("marks an overdue need-by date, unless the card is in a done column", () => {
    const { unmount } = render_({ needBy: "2026-12-01" });
    expect(screen.getByText("Dec 1").closest("[data-overdue]")).toHaveAttribute("data-overdue", "true");
    unmount();
    render_({ needBy: "2026-12-01" }, { isDone: true });
    expect(screen.getByText("Dec 1").closest("[data-overdue]")).toHaveAttribute("data-overdue", "false");
  });

  it("does not mark a future need-by date overdue", () => {
    render_({ needBy: "2026-12-25" });
    expect(screen.getByText("Dec 25").closest("[data-overdue]")).toHaveAttribute("data-overdue", "false");
  });

  it("highlights needs-info", () => {
    const { container } = render_({ needsInfo: true });
    expect(screen.getByText(/needs info/i)).toBeInTheDocument();
    expect(container.querySelector("[data-needs-info='true']")).not.toBeNull();
  });

  it("hides the requester name unless showRequester", () => {
    const { unmount } = render_();
    expect(screen.queryByText("Dad")).toBeNull();
    unmount();
    render_({}, { showRequester: true });
    expect(screen.getByText("Dad")).toBeInTheDocument();
  });

  it("shows the estimate and label chips", () => {
    render_(
      { estMinutes: 90, estGrams: 40, labelIds: ["l1"] },
      { labelsById: { l1: { name: "gift", color: "#f00" } } },
    );
    expect(screen.getByText("1h 30m · 40g")).toBeInTheDocument();
    expect(screen.getByText("gift")).toBeInTheDocument();
  });

  it("shows the thumbnail from the attachment endpoint, and none when there is no image", () => {
    const { container, unmount } = render_({ thumbnailId: "a1b2" });
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("/api/attachments/a1b2?variant=thumb");
    expect(img?.getAttribute("alt")).toBe("");
    unmount();
    const { container: c2 } = render_({ thumbnailId: null });
    expect(c2.querySelector("img")).toBeNull();
  });

  it("has no drag handle and no Move-to menu without canMove", () => {
    render_();
    expect(screen.queryByLabelText(/drag/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /move to/i })).toBeNull();
  });

  it("has a drag handle and a Move-to menu with canMove", () => {
    render_({}, { canMove: true });
    expect(screen.getByLabelText(/drag/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /move to/i })).toBeInTheDocument();
    void within;
  });

  it("moves the card to the column picked in the Move-to menu", async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render_({}, { canMove: true, onMove });
    await user.click(screen.getByRole("button", { name: /move to/i }));
    await user.click(await screen.findByRole("menuitem", { name: "Ready" }));
    expect(screen.queryByRole("menuitem", { name: "Backlog" })).toBeNull(); // current column is left out
    expect(onMove).toHaveBeenCalledWith("c2");
  });
});
