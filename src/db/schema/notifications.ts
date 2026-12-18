import { index, jsonb, pgEnum, pgTable, timestamp, text, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { prints } from "./prints";

export const printEventTypeEnum = pgEnum("print_event_type", [
  "created",
  "updated",
  "moved",
  "commented",
  "attachment_added",
  "attachment_removed",
  "needs_info_set",
  "needs_info_cleared",
  "duplicated",
  "archived",
  "deleted",
  "restored",
]);

export type DiffEntry = { field: string; from: unknown; to: unknown };

/** History. printId has no cascade: history must survive; prints are soft-deleted. */
export const printEvents = pgTable(
  "print_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    printId: uuid("print_id")
      .notNull()
      .references(() => prints.id),
    /** Null = system action (e.g. the archive sweep). */
    actorId: text("actor_id").references(() => user.id),
    type: printEventTypeEnum("type").notNull(),
    diff: jsonb("diff").$type<DiffEntry[]>().notNull().default([]),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("print_events_print_idx").on(t.printId, t.createdAt)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => printEvents.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("notifications_recipient_event_uniq").on(t.recipientId, t.eventId),
    index("notifications_recipient_idx").on(t.recipientId, t.readAt),
  ],
);
