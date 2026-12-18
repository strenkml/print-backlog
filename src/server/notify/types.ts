export type NotificationDTO = {
  id: string;
  eventId: string;
  printId: string;
  printTitle: string;
  type: string;
  actorName: string | null;
  summary: string;
  createdAt: string;
  readAt: string | null;
};

export type NtfyMessage = {
  title: string;
  body: string;
  /** Deep link opened when the push is tapped. */
  click: string;
  /** ntfy priority 1 (min) to 5 (max); default 3. */
  priority?: 1 | 2 | 3 | 4 | 5;
  tags?: string[];
};

/** One recipient's copy of a notification, sent after the transaction commits. */
export type Delivery = { userId: string; dto: NotificationDTO; ntfy: NtfyMessage };
