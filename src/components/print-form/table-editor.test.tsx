// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { type TableEditorValue, TableEditor } from "./table-editor";

afterEach(cleanup);

function Harness({ initial, canEditPrinted = false }: { initial: TableEditorValue; canEditPrinted?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TableEditor value={value} onChange={setValue} canEditPrinted={canEditPrinted} />
      <pre data-testid="state">{JSON.stringify(value)}</pre>
    </>
  );
}
const state = () => JSON.parse(screen.getByTestId("state").textContent!) as TableEditorValue;

const openColumns = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: /edit columns/i }));

const withCols: TableEditorValue = {
  columns: [
    { key: "length", label: "Length", unit: "mm" },
    { key: "width", label: "Width", unit: "mm" },
  ],
  rows: [
    { values: { length: "40", width: "20" }, qty: 3, printedCount: 0 },
    { values: { length: "60", width: "30" }, qty: 2, printedCount: 0 },
  ],
};

describe("TableEditor", () => {
  it("shows the running total of piece quantities", () => {
    render(<Harness initial={withCols} />);
    expect(screen.getByText("Total: 5 pieces")).toBeInTheDocument();
  });

  it("adds a row and updates the total when its quantity changes", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await user.click(screen.getByRole("button", { name: /add row/i }));
    expect(state().rows).toHaveLength(3);
    expect(screen.getByText("Total: 6 pieces")).toBeInTheDocument();
    const qty = screen.getAllByLabelText(/^Quantity, row/)[2];
    await user.clear(qty);
    await user.type(qty, "4");
    expect(screen.getByText("Total: 9 pieces")).toBeInTheDocument();
  });

  it("removes a row", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await user.click(screen.getByRole("button", { name: "Remove row 1" }));
    expect(state().rows).toHaveLength(1);
    expect(screen.getByText("Total: 2 pieces")).toBeInTheDocument();
  });

  it("keeps the table clean: column names show as headers, editing happens in a dialog", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    expect(screen.getByText("Length", { selector: "th" })).toHaveTextContent("Length (mm)");
    expect(screen.queryByLabelText("Column 1 name")).toBeNull();
    await openColumns(user);
    expect(screen.getByLabelText("Column 1 name")).toHaveValue("Length");
  });

  it("adds a column with a unique key, a placeholder instead of a name, and an optional unit", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await openColumns(user);
    await user.click(screen.getByRole("button", { name: /add column/i }));
    const name = screen.getByLabelText("Column 3 name");
    expect(name).toHaveValue("");
    expect(name).toHaveAttribute("placeholder", expect.stringMatching(/length/i));
    await user.type(name, "Depth");
    const keys = state().columns.map((c) => c.key);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(3);
    expect(state().columns[2]).toMatchObject({ label: "Depth" });
    expect(state().columns[2].unit).toBeUndefined();
  });

  it("drops columns that were never named when the dialog is closed", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await openColumns(user);
    await user.click(screen.getByRole("button", { name: /add column/i }));
    expect(state().columns).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(state().columns).toHaveLength(2);
  });

  it("has a drag handle for each column in the dialog and no arrow buttons", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await openColumns(user);
    expect(screen.getByRole("button", { name: "Reorder Length" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reorder Width" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /move length/i })).toBeNull();
  });

  it("renames a column without changing its key", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await openColumns(user);
    const label = screen.getByLabelText("Column 1 name");
    await user.clear(label);
    await user.type(label, "Height");
    expect(state().columns[0]).toMatchObject({ key: "length", label: "Height" });
  });

  it("asks before removing a column that has values, and keeps it on cancel", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await openColumns(user);
    await user.click(screen.getByRole("button", { name: "Remove column Width" }));
    expect(screen.getByText(/2 values will be lost/i)).toBeInTheDocument();
    expect(state().columns).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(state().columns).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Remove column Width" }));
    await user.click(screen.getByRole("button", { name: /remove anyway/i }));
    expect(state().columns.map((c) => c.key)).toEqual(["length"]);
    expect(state().rows.every((r) => !("width" in r.values))).toBe(true);
  });

  it("removes an empty column without asking", async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={{
          columns: [{ key: "a", label: "A" }],
          rows: [{ values: {}, qty: 1, printedCount: 0 }],
        }}
      />,
    );
    await openColumns(user);
    await user.click(screen.getByRole("button", { name: "Remove column A" }));
    expect(state().columns).toHaveLength(0);
  });

  it("Enter in a cell goes to the first column of the next row, adding a row after the last, without submitting the form", async () => {
    const user = userEvent.setup();
    let submitted = false;
    render(
      <form onSubmit={(e) => { e.preventDefault(); submitted = true; }}>
        <Harness initial={withCols} />
      </form>,
    );
    const length1 = screen.getByLabelText("Length, row 1");
    await user.click(length1);
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Length, row 2")).toHaveFocus();
    expect(state().rows).toHaveLength(2);

    await user.keyboard("{Enter}");
    expect(state().rows).toHaveLength(3);
    expect(screen.getByLabelText("Length, row 3")).toHaveFocus();
    expect(submitted).toBe(false);

    await user.click(screen.getByLabelText("Quantity, row 3"));
    await user.keyboard("{Enter}");
    expect(state().rows).toHaveLength(4);
    expect(screen.getByLabelText("Length, row 4")).toHaveFocus();
    expect(submitted).toBe(false);
  });

  it("arrow keys move between cells, leaving a text cell only at the caret's edge", async () => {
    const user = userEvent.setup();
    render(<Harness initial={{ ...withCols, rows: [{ values: { length: "ab" }, qty: 1, printedCount: 0 }, { values: {}, qty: 1, printedCount: 0 }] }} />);
    const len1 = screen.getByLabelText("Length, row 1");
    await user.click(len1);
    await user.keyboard("{ArrowDown}");
    expect(screen.getByLabelText("Length, row 2")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(len1).toHaveFocus();

    // Caret mid-text: right arrow moves the caret, not the focus.
    (len1 as HTMLInputElement).setSelectionRange(0, 0);
    await user.keyboard("{ArrowRight}");
    expect(len1).toHaveFocus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByLabelText("Width, row 1")).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByLabelText("Quantity, row 1")).toHaveFocus();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(len1).toHaveFocus();
  });

  it("shows printed counts read-only unless canEditPrinted", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness initial={withCols} />);
    expect(screen.queryByLabelText(/^Printed, row/)).toBeNull();
    unmount();
    render(<Harness initial={withCols} canEditPrinted />);
    const printed = screen.getAllByLabelText(/^Printed, row/)[0];
    await user.clear(printed);
    await user.type(printed, "2");
    expect(state().rows[0].printedCount).toBe(2);
    void within;
  });
});
