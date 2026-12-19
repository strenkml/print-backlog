// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { formatInstant } from "@/lib/format";
import { LocalTime } from "./local-time";

it("renders UTC on the server and the browser zone once hydrated", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const el = <LocalTime iso="2026-12-19T23:10:00.000Z" />;
  const html = renderToString(el);
  const div = document.createElement("div");
  div.innerHTML = html;
  document.body.appendChild(div);
  const seen: string[] = [div.textContent!];
  await act(async () => {
    hydrateRoot(div, el);
  });
  seen.push(div.textContent!);
  expect(seen[0]).toBe("Dec 19, 11:10 PM");
  expect(seen[1]).toBe(formatInstant("2026-12-19T23:10:00.000Z", "datetime"));
});
