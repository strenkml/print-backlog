import { z } from "zod";

export const MATERIALS = ["pla", "petg", "tpu", "asa", "abs", "other", "any"] as const;
export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

function isHttpUrlOrEmpty(v: string): boolean {
  if (v === "") return true;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

const optionalText = (max: number) => z.string().trim().max(max).nullish();

const tableColumnSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,40}$/, "Use lowercase letters, digits and underscores"),
  label: z.string().trim().min(1).max(60),
  unit: z.string().trim().max(10).optional(),
});

const tableRowSchema = z
  .object({
    id: z.string().uuid().optional(),
    values: z.record(z.string(), z.union([z.string().max(200), z.number(), z.null()])),
    qty: z.number().int().min(1).max(999),
    printedCount: z.number().int().min(0),
  })
  .refine((r) => r.printedCount <= r.qty, {
    message: "Printed count cannot exceed quantity",
    path: ["printedCount"],
  });

export const printInputSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200),
    description: optionalText(5000),
    sourceUrl: z
      .string()
      .trim()
      .refine(isHttpUrlOrEmpty, "Enter a full link starting with http:// or https://")
      .nullish(),
    onshapeLocation: optionalText(300),
    material: z.enum(MATERIALS),
    materialOther: optionalText(60),
    color: optionalText(60),
    colorAnyOk: z.boolean(),
    quantity: z.number().int().min(1).max(999),
    priority: z.enum(PRIORITIES),
    needBy: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).nullish(),
    labelIds: z.array(z.string().uuid()).max(20),
    tableColumns: z.array(tableColumnSchema).max(8),
    tableRows: z.array(tableRowSchema).max(100),
    // Admin-only; services ignore these for members. `requesterId` (the owner) is only used on create.
    requesterId: z.string().min(1).nullish(),
    /** Admin-only, create only: the column the print starts in (default: the "starts here" column). */
    columnId: z.string().uuid().nullish(),
    printerId: z.string().uuid().nullish(),
    estMinutes: z.number().int().min(0).max(100000).nullish(),
    estGrams: z.number().int().min(0).max(100000).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.material === "other" && !v.materialOther?.trim()) {
      ctx.addIssue({ code: "custom", path: ["materialOther"], message: "Describe the material" });
    }
    const keys = v.tableColumns.map((c) => c.key);
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: ["tableColumns"], message: "Column keys must be unique" });
    }
  });

export type PrintInput = z.infer<typeof printInputSchema>;

/** Empty strings become null, stale row values and a stale materialOther are dropped. */
export function normalizePrintInput(input: PrintInput) {
  const blank = (s: string | null | undefined) => (s && s.trim() !== "" ? s.trim() : null);
  const keys = new Set(input.tableColumns.map((c) => c.key));
  return {
    ...input,
    description: blank(input.description),
    sourceUrl: blank(input.sourceUrl),
    onshapeLocation: blank(input.onshapeLocation),
    color: blank(input.color),
    needBy: blank(input.needBy),
    materialOther: input.material === "other" ? blank(input.materialOther) : null,
    requesterId: input.requesterId || null,
    columnId: input.columnId || null,
    printerId: input.printerId ?? null,
    estMinutes: input.estMinutes ?? null,
    estGrams: input.estGrams ?? null,
    tableRows: input.tableRows.map((r) => ({
      ...r,
      values: Object.fromEntries(Object.entries(r.values).filter(([k]) => keys.has(k))),
    })),
  };
}
