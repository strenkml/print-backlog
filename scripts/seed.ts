import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { user } from "../src/db/schema";
import { seedBase } from "../src/db/seed";
import { createUser } from "../src/server/services/users";

async function main() {
  await seedBase(db);

  const username = process.env.ADMIN_USERNAME?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (username && password) {
    const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.username, username));
    if (!existing) {
      // Bootstrap: the very first admin has no admin actor to authorize it.
      const bootstrap = { id: "bootstrap", role: "admin" as const, permissions: {} as never };
      await createUser(bootstrap, { username, password, name: username, role: "admin" });
      console.log(`created admin "${username}"`);
    }
  } else {
    console.log("ADMIN_USERNAME / ADMIN_PASSWORD not set; skipping admin creation");
  }
  console.log("seed complete");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
