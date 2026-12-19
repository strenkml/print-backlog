import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { __pg?: ReturnType<typeof postgres> };

// The timestamp columns carry no zone and are read back as UTC. `now()` defaults are written in the
// connection's zone, so pin it to UTC or a Postgres server set to another zone stores shifted times.
const client =
  globalForDb.__pg ?? postgres(process.env.DATABASE_URL!, { max: 10, connection: { TimeZone: "UTC" } });
if (process.env.NODE_ENV !== "production") globalForDb.__pg = client;

export const db = drizzle(client, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };
