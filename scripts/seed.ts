import { db } from "../src/db";
import { seedBase } from "../src/db/seed";

async function main() {
  await seedBase(db);
  // Admin creation is added in the auth task (needs Better Auth).
  console.log("seed complete");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
