// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Markdown } from "./markdown";

afterEach(cleanup);

describe("Markdown", () => {
  it("renders formatting, lists and links (opening in a new tab)", () => {
    render(<Markdown>{"**bold** and *soft*\n\n- one\n- two\n\n[docs](https://example.com)"}</Markdown>);
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const link = screen.getByRole("link", { name: "docs" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("keeps single newlines as line breaks, like the plain text it replaces", () => {
    const { container } = render(<Markdown>{"line one\nline two"}</Markdown>);
    expect(container.querySelector("br")).not.toBeNull();
  });

  it("does not render raw html, scripts, javascript: links or images", () => {
    const { container } = render(
      <Markdown>{'<script>window.x=1</script><b onclick="x()">raw</b>\n\n[bad](javascript:alert(1))\n\n![pixel](https://evil.example/p.png)'}</Markdown>,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("link", { name: "bad" })?.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
    expect(screen.getByText("pixel")).toBeInTheDocument();
  });
});
