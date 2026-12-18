// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardCard } from "@/server/services/types";
import { ArchiveList } from "./archive-list";

afterEach(cleanup);

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const archiveAction = vi.fn<(id: string, archived: boolean) => Promise<{ ok: true; data: undefined }>>(async () => ({ ok: true, data: undefined }));
vi.mock("@/app/(app)/actions", () => ({ archiveAction: (id: string, a: boolean) => archiveAction(id, a) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const card = (over: Partial<BoardCard> = {}): BoardCard => ({
  id: "p1", title: "Phone stand", material: "petg", materialOther: null, color: "black", colorAnyOk: false, quantity: 2,
  priority: "normal", needBy: null, columnId: "c1", position: "a0", requesterId: "u1", requesterName: "dad", printerId: null,
  estMinutes: null, estGrams: null, needsInfo: false, labelIds: [], rowQty: 0, rowPrinted: 0, thumbnailId: null,
  archivedAt: new Date("2026-12-10T12:00:00Z"), ...over,
});
const items = [
  { card: card(), columnName: "Done" },
  { card: card({ id: "p2", title: "Shelf bracket", requesterName: "matt", archivedAt: new Date("2026-12-12T12:00:00Z") }), columnName: "Done" },
];

describe("ArchiveList", () => {
  it("lists archived prints newest-archived first, each linking to its page", () => {
    render(<ArchiveList items={items} showRequester canRestore={false} />);
    const links = screen.getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")]);
    expect(links).toEqual([["Shelf bracket", "/prints/p2"], ["Phone stand", "/prints/p1"]]);
  });

  it("shows the requester only when allowed", () => {
    const { rerender } = render(<ArchiveList items={items} showRequester canRestore={false} />);
    expect(screen.getByText("matt")).toBeInTheDocument();
    rerender(<ArchiveList items={items} showRequester={false} canRestore={false} />);
    expect(screen.queryByText("matt")).toBeNull();
  });

  it("offers Restore only to admins and calls the unarchive action", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ArchiveList items={items} showRequester canRestore={false} />);
    expect(screen.queryByRole("button", { name: /restore/i })).toBeNull();
    rerender(<ArchiveList items={items} showRequester canRestore />);
    await user.click(screen.getByRole("button", { name: "Restore Phone stand" }));
    await waitFor(() => expect(archiveAction).toHaveBeenCalledWith("p1", false));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("says so when the archive is empty", () => {
    render(<ArchiveList items={[]} showRequester canRestore />);
    expect(screen.getByText("Nothing archived.")).toBeInTheDocument();
  });
});
