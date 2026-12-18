import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { boardColumns, labels, printers, user } from "@/db/schema";
import { type Actor, can } from "@/server/authz";

export type FilterOptions = {
  requesters: { id: string; name: string }[];
  printers: { id: string; name: string }[];
  labels: { id: string; name: string; color: string }[];
};

/** Choices for the board's filter bar. Requesters only for people who can see other people's prints. */
export async function getFilterOptions(actor: Actor): Promise<FilterOptions> {
  const seesAll = can(actor, "admin") || actor.permissions.canViewAll;
  const [requesters, printerRows, labelRows] = await Promise.all([
    seesAll
      ? db.select({ id: user.id, name: user.name }).from(user).orderBy(asc(user.name))
      : Promise.resolve([]),
    db.select({ id: printers.id, name: printers.name }).from(printers).where(eq(printers.active, true)).orderBy(asc(printers.name)),
    db.select({ id: labels.id, name: labels.name, color: labels.color }).from(labels).orderBy(asc(labels.name)),
  ]);
  return { requesters, printers: printerRows, labels: labelRows };
}

export async function listColumns() {
  return db.select().from(boardColumns).orderBy(asc(boardColumns.position));
}
