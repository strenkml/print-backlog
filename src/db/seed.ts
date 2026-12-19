import { count } from "drizzle-orm";
import type { Db } from "./index";
import { appSettings, boardColumns } from "./schema";

const DEFAULT_COLUMNS = [
  { name: "Backlog", isDone: false, notifyRequester: false, startsHere: false },
  { name: "Ready", isDone: false, notifyRequester: false, startsHere: true },
  { name: "Printing", isDone: false, notifyRequester: true, startsHere: false },
  { name: "Done", isDone: true, notifyRequester: true, startsHere: false },
];

/** Seeds default columns (only if none exist) and the settings singleton. Idempotent. */
export async function seedBase(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: count() }).from(boardColumns);
    if (n === 0) {
      await tx.insert(boardColumns).values(DEFAULT_COLUMNS.map((c, i) => ({ ...c, position: i })));
    }
    await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing();
  });
}
