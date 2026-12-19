import { mkdir } from "node:fs/promises";
import path from "node:path";
import { type Browser, type BrowserContext, type Page, expect } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

export const ADMIN = { username: process.env.E2E_ADMIN_USERNAME!, password: process.env.E2E_ADMIN_PASSWORD! };
export const NTFY_URL = process.env.E2E_NTFY_URL!;

export type Account = { username: string; name: string; password: string };
export const account = (username: string): Account => ({
  username,
  name: username[0].toUpperCase() + username.slice(1),
  password: `${username}-e2e-password-1`,
});

const authDir = path.resolve("e2e/.auth");

/**
 * A browser context signed in as the given user. Sign-in is limited to 5 a minute, so each user
 * signs in once per run and the session is reused from a saved storage state.
 */
export async function contextFor(browser: Browser, who: { username: string; password: string }): Promise<BrowserContext> {
  const file = path.join(authDir, `${who.username}.json`);
  const baseURL = process.env.E2E_BASE_URL!;
  try {
    return await browser.newContext({ baseURL, storageState: file });
  } catch {
    // no saved session yet
  }
  await mkdir(authDir, { recursive: true });
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Username").fill(who.username);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Members created by an admin start on a temporary password and must pick their own first.
  const setup = page.getByLabel("Temporary password");
  if (await setup.or(page.getByRole("link", { name: "Board" })).first().waitFor().then(() => setup.isVisible())) {
    await setup.fill(who.password);
    await page.getByLabel("New password", { exact: true }).fill(`${who.password}-own`);
    await page.getByLabel("New password again").fill(`${who.password}-own`);
    await page.getByRole("button", { name: "Save password" }).click();
    await page.getByRole("button", { name: "Continue to the board" }).click();
  }
  await expect(page.getByRole("link", { name: "Board" })).toBeVisible();
  await ctx.storageState({ path: file });
  await page.close();
  return ctx;
}

/** Creates a member through Admin > Users and returns their login. */
export async function createMember(admin: Page, who: Account) {
  await admin.goto("/admin/users");
  await admin.getByLabel("Username", { exact: true }).fill(who.username);
  await admin.getByLabel("Display name").fill(who.name);
  await admin.getByLabel("Temporary password", { exact: true }).fill(who.password);
  await admin.getByRole("button", { name: "Create user" }).click();
  await expect(admin.getByText(`@${who.username}`)).toBeVisible();
}

/** A small valid PNG, so the server's image check and thumbnailing run for real. */
export const tinyPng = () => sharp({ create: { width: 32, height: 24, channels: 3, background: "#d33" } }).png().toBuffer();

export const card = (page: Page, title: string) => page.locator("article", { hasText: title });
export const column = (page: Page, name: string) => page.locator(`section[aria-label="${name}"]`);

export type NtfyRequest = { method: string; url: string; body: Record<string, unknown> };
export async function ntfyRequests(): Promise<NtfyRequest[]> {
  const res = await fetch(`${NTFY_URL}/__requests`);
  return (await res.json()) as NtfyRequest[];
}

/** Direct database access for the one thing the UI cannot do: pretend time has passed. */
export async function withDb<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(process.env.E2E_DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

export function printIdFromUrl(url: string): string {
  const m = /\/prints\/([0-9a-f-]{36})/.exec(url);
  if (!m) throw new Error(`no print id in ${url}`);
  return m[1];
}
