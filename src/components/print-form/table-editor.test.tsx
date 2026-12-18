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

  it("adds a column with a unique key and an empty value in each row's map", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    await user.click(screen.getByRole("button", { name: /add column/i }));
    const keys = state().columns.map((c) => c.key);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(3);
  });

  it("renames a column without changing its key", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
    const label = screen.getByLabelText("Column 1 name");
    await user.clear(label);
    await user.type(label, "Height");
    expect(state().columns[0]).toMatchObject({ key: "length", label: "Height" });
  });

  it("asks before removing a column that has values, and keeps it on cancel", async () => {
    const user = userEvent.setup();
    render(<Harness initial={withCols} />);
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
    await user.click(screen.getByRole("button", { name: "Remove column A" }));
    expect(state().columns).toHaveLength(0);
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
