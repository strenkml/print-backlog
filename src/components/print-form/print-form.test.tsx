// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MATERIALS } from "@/lib/materials";
import { uploadFiles } from "@/lib/upload";
import { PrintForm } from "./print-form";

afterEach(cleanup);

vi.mock("@/lib/upload", () => ({ uploadFiles: vi.fn(async () => []) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const options = {
  labels: [{ id: "5f1c3a52-8f0e-4c1b-9a41-0d3b6a7f2e10", name: "gift", color: "#f00" }],
  printers: [{ id: "6f1c3a52-8f0e-4c1b-9a41-0d3b6a7f2e10", name: "MK4" }],
};
type OnSubmit = React.ComponentProps<typeof PrintForm>["onSubmit"];
const ok: OnSubmit = async () => ({ ok: true, data: { id: "p1" } });
const setup = (props: Partial<React.ComponentProps<typeof PrintForm>> = {}) => {
  const onSubmit = vi.fn<OnSubmit>(ok);
  render(<PrintForm mode="create" isAdmin={false} options={options} onSubmit={onSubmit} {...props} />);
  return { onSubmit, user: userEvent.setup() };
};

describe("material picker", () => {
  it("offers PLA, PETG, TPU, ASA, Other and No preference, each with its description", () => {
    setup();
    for (const key of ["pla", "petg", "tpu", "asa", "other", "any"] as const) {
      const m = MATERIALS[key];
      expect(screen.getByRole("radio", { name: new RegExp(m.label) })).toBeInTheDocument();
      expect(screen.getByText(m.blurb)).toBeInTheDocument();
    }
  });

  it("does not offer ABS for a new print", () => {
    setup();
    expect(screen.queryByRole("radio", { name: /ABS/ })).toBeNull();
  });

  it("defaults to No preference", () => {
    setup();
    expect(screen.getByRole("radio", { name: /No preference/ })).toBeChecked();
  });

  it("reveals a text field for Other and blocks submit until it is filled", async () => {
    const { onSubmit, user } = setup();
    expect(screen.queryByLabelText("Describe the material")).toBeNull();
    await user.type(screen.getByLabelText("Title"), "Hook");
    await user.click(screen.getByRole("radio", { name: /Other/ }));
    await user.click(screen.getByRole("button", { name: /create print/i }));
    expect(await screen.findByText("Describe the material", { selector: "p" })).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Describe the material"), "Nylon");
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ material: "other", materialOther: "Nylon" });
  });
});

describe("submitting", () => {
  it("requires a title", async () => {
    const { onSubmit, user } = setup();
    await user.click(screen.getByRole("button", { name: /create print/i }));
    expect(await screen.findByText(/too small|required|at least 1/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sends the filled-in values", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Title"), "Phone stand");
    await user.click(screen.getByRole("radio", { name: /PETG/ }));
    await user.type(screen.getByLabelText("Color"), "red");
    const qty = screen.getByLabelText("Quantity");
    await user.clear(qty);
    await user.type(qty, "3");
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      title: "Phone stand",
      material: "petg",
      color: "red",
      quantity: 3,
      priority: "normal",
      tableRows: [],
    });
  });

  it("shows a server error and stays on the form", async () => {
    const onSubmit = vi.fn<OnSubmit>(async () => ({ ok: false, error: "Nope, not allowed" }));
    const { user } = setup({ onSubmit });
    await user.type(screen.getByLabelText("Title"), "Hook");
    await user.click(screen.getByRole("button", { name: /create print/i }));
    expect(await screen.findByText("Nope, not allowed")).toBeInTheDocument();
  });

  it("uses the save label in edit mode", () => {
    setup({ mode: "edit" });
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });
});

describe("source link", () => {
  it("shows an Onshape icon for onshape links and always offers the Onshape location field", async () => {
    const { user } = setup();
    expect(screen.getByLabelText(/Onshape location/i)).toBeInTheDocument();
    expect(screen.queryByTitle("Onshape")).toBeNull();
    await user.type(screen.getByLabelText("Link"), "https://cad.onshape.com/documents/abc/w/def");
    expect(screen.getByTitle("Onshape")).toBeInTheDocument();
  });

  it("rejects a non-http link", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Title"), "Hook");
    await user.type(screen.getByLabelText("Link"), "javascript:alert(1)");
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).not.toHaveBeenCalled());
    expect(await screen.findByText(/full link/i)).toBeInTheDocument();
  });
});

describe("admin-only fields", () => {
  it("hides printer and estimates from members", () => {
    setup({ isAdmin: false });
    expect(screen.queryByLabelText("Printer")).toBeNull();
    expect(screen.queryByLabelText(/Estimated time/i)).toBeNull();
    expect(screen.queryByLabelText(/Estimated filament/i)).toBeNull();
  });
  it("shows them to admins and submits them", async () => {
    const { onSubmit, user } = setup({ isAdmin: true });
    await user.type(screen.getByLabelText("Title"), "Hook");
    await user.selectOptions(screen.getByLabelText("Printer"), "MK4");
    await user.type(screen.getByLabelText(/Estimated time/i), "90");
    await user.type(screen.getByLabelText(/Estimated filament/i), "40");
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      printerId: options.printers[0].id,
      estMinutes: 90,
      estGrams: 40,
    });
  });
});

describe("table mode", () => {
  it("uses the table total instead of the quantity field once rows exist", async () => {
    const { user } = setup();
    expect(screen.getByLabelText("Quantity")).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /multiple sizes/i }));
    await user.click(screen.getByRole("button", { name: /add row/i }));
    expect(screen.getByLabelText("Quantity")).toBeDisabled();
    expect(screen.getByText("Total: 1 piece")).toBeInTheDocument();
  });

  it("removes the table and goes back to a single quantity", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Title"), "Shelf");
    await user.click(screen.getByRole("button", { name: /multiple sizes/i }));
    await user.click(screen.getByRole("button", { name: /edit columns/i }));
    await user.click(screen.getByRole("button", { name: /add column/i }));
    await user.type(screen.getByLabelText("Column 1 name"), "Length");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /add row/i }));
    await user.click(screen.getByRole("button", { name: /remove table/i }));
    await user.click(within(screen.getByRole("alert")).getByRole("button", { name: /remove table/i }));
    expect(screen.getByRole("button", { name: /multiple sizes/i })).toBeInTheDocument();
    expect(screen.getByLabelText("Quantity")).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ tableColumns: [], tableRows: [] });
  });

  it("submits columns and rows", async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Title"), "Shelf");
    await user.click(screen.getByRole("button", { name: /multiple sizes/i }));
    await user.click(screen.getByRole("button", { name: /edit columns/i }));
    await user.click(screen.getByRole("button", { name: /add column/i }));
    await user.type(screen.getByLabelText("Column 1 name"), "Length");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: /add row/i }));
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const sent = onSubmit.mock.calls[0][0];
    expect(sent.tableColumns).toHaveLength(1);
    expect(sent.tableRows).toHaveLength(1);
    expect(sent.tableRows[0]).toMatchObject({ qty: 1, printedCount: 0 });
  });
});

describe("attachments on create", () => {
  it("uploads staged files to the new print after it is created", async () => {
    vi.mocked(uploadFiles).mockClear();
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Title"), "Hook");
    const photo = new File(["x"], "photo.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Add files"), photo);
    expect(screen.getByText("photo.png")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(uploadFiles).toHaveBeenCalledWith("p1", [photo]));
  });

  it("lets you remove a staged file before submitting", async () => {
    vi.mocked(uploadFiles).mockClear();
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText("Title"), "Hook");
    await user.upload(screen.getByLabelText("Add files"), new File(["x"], "photo.png", { type: "image/png" }));
    await user.click(screen.getByRole("button", { name: "Remove photo.png" }));
    expect(screen.queryByText("photo.png")).toBeNull();
    await user.click(screen.getByRole("button", { name: /create print/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(uploadFiles).not.toHaveBeenCalled();
  });

  it("does not offer the file picker in edit mode", () => {
    setup({ mode: "edit" });
    expect(screen.queryByLabelText("Add files")).toBeNull();
  });
});
