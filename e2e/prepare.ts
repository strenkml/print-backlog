/** Resets the _test database and the upload folder, then creates the default columns and the first admin. */
import { mkdir, rm } from "node:fs/promises";
import { migrateTestDb, resetDb } from "../src/test/db";

async function main() {
  await resetDb();
  await migrateTestDb();
  const uploads = process.env.UPLOAD_DIR;
  if (uploads) {
    await rm(uploads, { recursive: true, force: true });
    await mkdir(uploads, { recursive: true });
  }
  await rm("e2e/.auth", { recursive: true, force: true });
  await import("../scripts/seed"); // seeds, then exits the process
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
