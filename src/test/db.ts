import postgres from "postgres";

/** Truncates every table in the public schema of the test database. */
export async function resetDb(): Promise<void> {
  const sql = postgres(process.env.DATABASE_URL_TEST!, { max: 1 });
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
