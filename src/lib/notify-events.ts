/**
 * Event types a user can switch off, with the label shown on the settings page and the ntfy
 * priority the push is sent with (ntfy scale: 1 min, 2 low, 3 default, 4 high, 5 max).
 */
export const NOTIFY_EVENTS = [
  { type: "created", label: "A print is added", priority: 3, note: "High when the print is urgent" },
  { type: "updated", label: "A print is edited", priority: 3 },
  { type: "moved", label: "A print moves to a new column", priority: 3 },
  { type: "commented", label: "Someone comments", priority: 3 },
  { type: "needs_info_set", label: "Someone needs info about a print", priority: 4 },
  { type: "needs_info_cleared", label: "A question is answered", priority: 3 },
  { type: "deleted", label: "A print is deleted", priority: 3 },
] as const;

export const NTFY_PRIORITY_NAMES: Record<number, string> = { 1: "Min", 2: "Low", 3: "Default", 4: "High", 5: "Max" };

export type NtfyPriority = 1 | 2 | 3 | 4 | 5;

/** The app's standard ntfy priority for an event. Urgent new prints are bumped to high. */
export function standardNtfyPriority(type: string, print: { priority: string }): NtfyPriority {
  if (type === "created" && print.priority === "urgent") return 4;
  return NOTIFY_EVENTS.find((e) => e.type === type)?.priority ?? 3;
}

/** What one person gets: their own choice for this event if they made one, else the standard. */
export function ntfyPriorityFor(
  type: string,
  print: { priority: string },
  overrides: Partial<Record<string, NtfyPriority>> = {},
): NtfyPriority {
  return overrides[type] ?? standardNtfyPriority(type, print);
}

/** Events every admin hears about, for any print. Used by the recipient rules and the settings page. */
export const ADMIN_BROADCAST_EVENTS: ReadonlySet<string> = new Set(["created", "updated", "commented", "deleted", "needs_info_cleared"]);

/** Events the person who requested a print hears about for their own prints. Members hear nothing else. */
export const REQUESTER_EVENTS: ReadonlySet<string> = new Set(["commented", "needs_info_set", "moved"]);

/**
 * Toggles worth showing. Admins can be told about every event (broadcasts, plus the requester
 * events for prints they own); members only about the requester events.
 */
export function notifyEventsFor(role: "admin" | "member") {
  return role === "admin" ? NOTIFY_EVENTS : NOTIFY_EVENTS.filter((e) => REQUESTER_EVENTS.has(e.type));
}

export const NOTIFY_EVENT_TYPES: readonly string[] = NOTIFY_EVENTS.map((e) => e.type);
