// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadFiles } from "@/lib/upload";
import type { AttachmentDTO } from "@/server/services/attachments";
import { AttachmentsSection } from "./attachments";

afterEach(cleanup);

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/upload", () => ({ uploadFiles: vi.fn(async () => []) }));
vi.mock("@/app/(app)/actions", () => ({ removeAttachmentAction: vi.fn(async () => ({ ok: true, data: undefined })) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const img: AttachmentDTO = { id: "a1", printId: "p1", filename: "photo.png", mime: "image/png", size: 2048, kind: "image", createdAt: "2026-12-18T10:00:00.000Z", uploaderName: "dad" };
const model: AttachmentDTO = { ...img, id: "a2", filename: "bracket.stl", mime: "model/stl", kind: "model", size: 3 * 1024 * 1024 };

describe("AttachmentsSection", () => {
  it("shows image thumbnails linking to the full image, and models as download links", () => {
    render(<AttachmentsSection printId="p1" attachments={[img, model]} canEdit />);
    expect(screen.getByRole("img", { name: "photo.png" })).toHaveAttribute("src", "/api/attachments/a1?variant=thumb");
    expect(screen.getByRole("link", { name: /photo\.png/ })).toHaveAttribute("href", "/api/attachments/a1");
    const dl = screen.getByRole("link", { name: /bracket\.stl/ });
    expect(dl).toHaveAttribute("href", "/api/attachments/a2");
    expect(dl).toHaveAttribute("download", "bracket.stl");
    expect(screen.getByText("3.0 MB")).toBeInTheDocument();
  });

  it("hides upload and remove controls without edit rights", () => {
    render(<AttachmentsSection printId="p1" attachments={[img]} canEdit={false} />);
    expect(screen.queryByLabelText("Add files")).toBeNull();
    expect(screen.queryByRole("button", { name: /remove photo\.png/i })).toBeNull();
  });

  it("uploads picked files and refreshes", async () => {
    const user = userEvent.setup();
    render(<AttachmentsSection printId="p1" attachments={[]} canEdit />);
    const f = new File(["x"], "new.stl");
    await user.upload(screen.getByLabelText("Add files"), f);
    await waitFor(() => expect(uploadFiles).toHaveBeenCalledWith("p1", [f]));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("removes only after an inline confirm", async () => {
    const user = userEvent.setup();
    const { removeAttachmentAction } = await import("@/app/(app)/actions");
    render(<AttachmentsSection printId="p1" attachments={[model]} canEdit />);
    await user.click(screen.getByRole("button", { name: "Remove bracket.stl" }));
    expect(removeAttachmentAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remove anyway" }));
    await waitFor(() => expect(removeAttachmentAction).toHaveBeenCalledWith("p1", "a2"));
  });
});
