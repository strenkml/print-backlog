/** Event types a user can switch off, with the label shown on the settings page. */
export const NOTIFY_EVENTS = [
  { type: "created", label: "A print is added" },
  { type: "updated", label: "A print is edited" },
  { type: "moved", label: "A print moves to a new column" },
  { type: "commented", label: "Someone comments" },
  { type: "needs_info_set", label: "Someone needs info about a print" },
  { type: "needs_info_cleared", label: "A question is answered" },
  { type: "deleted", label: "A print is deleted" },
] as const;

export const NOTIFY_EVENT_TYPES: readonly string[] = NOTIFY_EVENTS.map((e) => e.type);
