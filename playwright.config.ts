import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { defineConfig } from "@playwright/test";

const PORT = 3200;
const NTFY_PORT = 3299;
const fileEnv = parseEnv(readFileSync(path.resolve(".env.test"), "utf8"));

const testDbUrl = fileEnv.DATABASE_URL_TEST;
if (!testDbUrl || !/_test(\?|$)/.test(testDbUrl)) {
  throw new Error("e2e refuses to run: DATABASE_URL_TEST in .env.test must end in _test");
}

/** Environment for the app under test: the _test database, a mock ntfy server, a throwaway upload folder. */
const appEnv: Record<string, string> = {
  ...fileEnv,
  DATABASE_URL: testDbUrl,
  APP_URL: `http://localhost:${PORT}`,
  BETTER_AUTH_URL: `http://localhost:${PORT}`,
  NTFY_SERVER_URL: `http://127.0.0.1:${NTFY_PORT}`,
  NTFY_TOKEN: "",
  UPLOAD_DIR: path.resolve("e2e/.uploads"),
  ARCHIVE_SWEEP_MIN_GAP_MS: "0",
  E2E_NTFY_PORT: String(NTFY_PORT),
};

// Specs read these from process.env (config is loaded in every worker).
Object.assign(process.env, {
  E2E_BASE_URL: `http://localhost:${PORT}`,
  E2E_NTFY_URL: `http://127.0.0.1:${NTFY_PORT}`,
  E2E_ADMIN_USERNAME: fileEnv.ADMIN_USERNAME,
  E2E_ADMIN_PASSWORD: fileEnv.ADMIN_PASSWORD,
  E2E_DATABASE_URL: testDbUrl,
});

export default defineConfig({
  testDir: "./e2e",
  // Specs share one app and one database, and sign-in is rate limited, so run them one after another.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The system Chrome avoids downloading Playwright's own browser build. Set E2E_BUNDLED_BROWSER=1 to use that instead.
    channel: process.env.E2E_BUNDLED_BROWSER ? undefined : "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "pnpm exec tsx e2e/ntfy-mock.ts",
      url: `http://127.0.0.1:${NTFY_PORT}/__requests`,
      env: appEnv,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // Reset the _test database, then build and start the production server against it.
      command: `pnpm exec tsx e2e/prepare.ts && pnpm exec next build && pnpm exec next start -p ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      env: appEnv,
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
