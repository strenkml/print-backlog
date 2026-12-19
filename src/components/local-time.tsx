"use client";

import { useSyncExternalStore } from "react";
import { type InstantFormat, formatInstant } from "@/lib/format";

const subscribe = () => () => {};

/**
 * A moment in time shown in the viewer's own time zone. The server does not know that zone, so the
 * server render and the hydration pass both use UTC; the browser's zone takes over right after.
 */
export function LocalTime({ iso, format = "datetime", className }: { iso: string | Date; format?: InstantFormat; className?: string }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  const value = typeof iso === "string" ? iso : iso.toISOString();
  return (
    <time dateTime={value} className={className} title={inBrowser ? undefined : "UTC"}>
      {formatInstant(value, format, inBrowser ? undefined : "UTC")}
    </time>
  );
}
