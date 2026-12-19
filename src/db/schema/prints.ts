import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { boardColumns, labels, printers } from "./board";

export const materialEnum = pgEnum("material", ["pla", "petg", "tpu", "asa", "abs", "other", "any"]);
export const priorityEnum = pgEnum("priority", ["low", "normal", "high", "urgent"]);
export const attachmentKindEnum = pgEnum("attachment_kind", ["image", "model"]);

export type TableColumnDef = { key: string; label: string; unit?: string };

/** Fractional-index keys are base62 and must compare bytewise. */
const orderKey = customType<{ data: string }>({
  dataType: () => 'text collate "C"',
});

export const prints = pgTable(
  "prints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description"),
    sourceUrl: text("source_url"),
    onshapeLocation: text("onshape_location"),
    material: materialEnum("material").notNull().default("any"),
    materialOther: text("material_other"),
    color: text("color"),
    colorAnyOk: boolean("color_any_ok").notNull().default(false),
    quantity: integer("quantity").notNull().default(1),
    priority: priorityEnum("priority").notNull().default("normal"),
    needBy: date("need_by", { mode: "string" }),
    columnId: uuid("column_id")
      .notNull()
      .references(() => boardColumns.id),
    position: orderKey("position").notNull(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => user.id),
    printerId: uuid("printer_id").references(() => printers.id, { onDelete: "set null" }),
    estMinutes: integer("est_minutes"),
    estGrams: integer("est_grams"),
    /** Saved but not filed yet: hidden from the board, search and notifications until published. */
    isDraft: boolean("is_draft").notNull().default(false),
    needsInfo: boolean("needs_info").notNull().default(false),
    needsInfoNote: text("needs_info_note"),
    tableColumns: jsonb("table_columns").$type<TableColumnDef[]>().notNull().default([]),
    duplicatedFromId: uuid("duplicated_from_id").references((): AnyPgColumn => prints.id, {
      onDelete: "set null",
    }),
    completedAt: timestamp("completed_at"),
    archivedAt: timestamp("archived_at"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("prints_column_position_uniq").on(t.columnId, t.position),
    index("prints_requester_idx").on(t.requesterId),
    check("prints_quantity_positive", sql`${t.quantity} >= 1`),
  ],
);

export const printLabels = pgTable(
  "print_labels",
  {
    printId: uuid("print_id")
      .notNull()
      .references(() => prints.id, { onDelete: "cascade" }),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.printId, t.labelId] })],
);

export const printTableRows = pgTable(
  "print_table_rows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    printId: uuid("print_id")
      .notNull()
      .references(() => prints.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    values: jsonb("values").$type<Record<string, unknown>>().notNull().default({}),
    qty: integer("qty").notNull().default(1),
    printedCount: integer("printed_count").notNull().default(0),
  },
  (t) => [
    index("print_table_rows_print_idx").on(t.printId, t.position),
    check("print_table_rows_qty_positive", sql`${t.qty} >= 1`),
    check("print_table_rows_printed_range", sql`${t.printedCount} >= 0 AND ${t.printedCount} <= ${t.qty}`),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    printId: uuid("print_id")
      .notNull()
      .references(() => prints.id, { onDelete: "cascade" }),
    uploaderId: text("uploader_id")
      .notNull()
      .references(() => user.id),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    storagePath: text("storage_path").notNull(),
    kind: attachmentKindEnum("kind").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("attachments_print_idx").on(t.printId)],
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    printId: uuid("print_id")
      .notNull()
      .references(() => prints.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    editedAt: timestamp("edited_at"),
  },
  (t) => [index("comments_print_idx").on(t.printId, t.createdAt)],
);
