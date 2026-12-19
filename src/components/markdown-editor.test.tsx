// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownEditor } from "./markdown-editor";

afterEach(cleanup);

function Harness({ initial = "" }: { initial?: string }) {
  const [v, setV] = useState(initial);
  return <MarkdownEditor label="Notes" value={v} onChange={setV} />;
}

describe("MarkdownEditor", () => {
  it("starts on Write with a labelled textarea and the markdown hint link", () => {
    render(<Harness />);
    expect(screen.getByRole("tab", { name: "Write" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Notes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /syntax guide/i })).toHaveAttribute("href", expect.stringContaining("markdownguide.org"));
  });

  it("previews the rendered text and goes back to the untouched source", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText("Notes"), "**loud** text");
    await user.click(screen.getByRole("tab", { name: "Preview" }));
    expect(screen.queryByLabelText("Notes")).toBeNull();
    expect(screen.getByText("loud").tagName).toBe("STRONG");
    await user.click(screen.getByRole("tab", { name: "Write" }));
    expect(screen.getByLabelText("Notes")).toHaveValue("**loud** text");
  });

  it("says so when there is nothing to preview", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("tab", { name: "Preview" }));
    expect(screen.getByText("Nothing to preview.")).toBeInTheDocument();
  });
});
