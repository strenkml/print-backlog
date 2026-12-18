import { loadEnv } from "vite";
import { migrateTestDb } from "./db";

export default async function setup() {
  Object.assign(process.env, loadEnv("test", process.cwd(), ""));
  await migrateTestDb();
}
