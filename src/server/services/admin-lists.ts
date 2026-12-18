import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { labels, printers } from "@/db/schema";
import { UUID_RE } from "@/lib/uuid";
import { type Actor, ForbiddenError, NotFoundError, ValidationError, can } from "@/server/authz";

export type PrinterDTO = typeof printers.$inferSelect;
export type LabelDTO = typeof labels.$inferSelect;

function requireAdmin(actor: Actor) {
  if (!can(actor, "admin")) throw new ForbiddenError();
}

function cleanName(raw: string, what: string): string {
  const name = raw.trim();
  if (!name) throw new ValidationError(`${what} name is required`);
  if (name.length > 60) throw new ValidationError(`${what} name must be at most 60 characters`);
  return name;
}

export async function listPrinters(actor: Actor): Promise<PrinterDTO[]> {
  requireAdmin(actor);
  return db.select().from(printers).orderBy(asc(printers.name));
}

export async function createPrinter(actor: Actor, input: { name: string }): Promise<PrinterDTO> {
  requireAdmin(actor);
  const [row] = await db.insert(printers).values({ name: cleanName(input.name, "Printer") }).returning();
  return row;
}

export async function setPrinterActive(actor: Actor, id: string, active: boolean): Promise<void> {
  requireAdmin(actor);
  if (!UUID_RE.test(id)) throw new NotFoundError();
  const res = await db.update(printers).set({ active }).where(eq(printers.id, id)).returning({ id: printers.id });
  if (res.length === 0) throw new NotFoundError();
}

export async function listLabels(actor: Actor): Promise<LabelDTO[]> {
  requireAdmin(actor);
  return db.select().from(labels).orderBy(asc(labels.name));
}

export async function createLabel(actor: Actor, input: { name: string; color: string }): Promise<LabelDTO> {
  requireAdmin(actor);
  const name = cleanName(input.name, "Label");
  if (!/^#[0-9a-fA-F]{6}$/.test(input.color)) throw new ValidationError("Pick a colour like #ff0000");
  try {
    const [row] = await db.insert(labels).values({ name, color: input.color.toLowerCase() }).returning();
    return row;
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") throw new ValidationError("A label with that name already exists");
    throw e;
  }
}

/** Removes the label from every print (join rows cascade); the prints stay. */
export async function deleteLabel(actor: Actor, id: string): Promise<void> {
  requireAdmin(actor);
  if (!UUID_RE.test(id)) throw new NotFoundError();
  const res = await db.delete(labels).where(eq(labels.id, id)).returning({ id: labels.id });
  if (res.length === 0) throw new NotFoundError();
}
