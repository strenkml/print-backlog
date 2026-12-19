import { boolean, check, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const boardColumns = pgTable("board_columns", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  position: integer("position").notNull(),
  isDone: boolean("is_done").notNull().default(false),
  notifyRequester: boolean("notify_requester").notNull().default(false),
  // new and reprinted prints land here; at most one column has it (none = the first column)
  startsHere: boolean("starts_here").notNull().default(false),
});

export const printers = pgTable("printers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
});

export const labels = pgTable("labels", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  color: text("color").notNull().default("#64748b"),
});

/** Singleton row (id = 1). */
export const appSettings = pgTable(
  "app_settings",
  {
    id: integer("id").primaryKey().default(1),
    archiveAfterDays: integer("archive_after_days").notNull().default(14),
    ntfyServerUrl: text("ntfy_server_url"),
    ntfyToken: text("ntfy_token"),
  },
  (t) => [
    check("app_settings_singleton", sql`${t.id} = 1`),
    check("app_settings_archive_days", sql`${t.archiveAfterDays} >= 1`),
  ],
);
