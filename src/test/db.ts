import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

function testUrl(): string {
  const url = process.env.DATABASE_URL_TEST;
  if (!url || !/_test(\?|$)/.test(url)) {
    throw new Error("DATABASE_URL_TEST must point at a database whose name ends in _test");
  }
  return url;
}

/** Applies all migrations to the test database. */
export async function migrateTestDb(): Promise<void> {
  const sql = postgres(testUrl(), { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  } finally {
    await sql.end();
  }
}

/** Truncates every table in the public schema of the test database. */
export async function resetDb(): Promise<void> {
  const sql = postgres(testUrl(), { max: 1, onnotice: () => {} });
  try {
    const tables = await sql<{ tablename: string }[]>`
      select tablename from pg_tables where schemaname = 'public'`;
    if (tables.length === 0) return;
    const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
    await sql.unsafe(`truncate ${list} restart identity cascade`);
  } finally {
    await sql.end();
  }
}
