import { type Page, expect, test } from "@playwright/test";
import { ADMIN, account, card, column, contextFor, createMember, ntfyRequests, printIdFromUrl, withDb, NTFY_URL } from "./helpers";

test.describe.configure({ mode: "serial" });

const mom = account("mom");
const TITLE = "Lifecycle bracket";
let printId = "";
let momTopic = "";

async function dragCard(page: Page, title: string, toColumn: string) {
  const handle = card(page, title).first().getByRole("button", { name: "Drag to move" });
  const target = column(page, toColumn);
  const h = (await handle.boundingBox())!;
  const t = (await target.boundingBox())!;
  const hx = h.x + h.width / 2;
  const hy = h.y + h.height / 2;
  // The board updates optimistically; wait for the server action so a reload cannot cut it off.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && "next-action" in r.request().headers());
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  await page.mouse.move(hx + 12, hy + 12, { steps: 5 });
  await page.mouse.move(t.x + t.width / 2, t.y + 90, { steps: 30 });
  await page.mouse.up();
  expect((await saved).ok()).toBe(true);
}

test("setup: admin adds mom; mom sets her ntfy topic and adds a black print", async ({ browser }) => {
  const admin = await (await contextFor(browser, ADMIN)).newPage();
  await createMember(admin, mom);

  const page = await (await contextFor(browser, mom)).newPage();
  await page.goto("/settings");
  await page.getByLabel("Push notifications (ntfy)").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Notification settings saved")).toBeVisible();
  momTopic = (await page.locator("code").first().textContent()) ?? "";
  expect(momTopic).toMatch(/^print-backlog-.+-[0-9a-f]{16}$/);

  await page.goto("/prints/new");
  await page.getByLabel("Title").fill(TITLE);
  await page.getByLabel("Color", { exact: true }).fill("black");
  await page.getByRole("button", { name: "Create print" }).click();
  await page.waitForURL(/\/prints\/[0-9a-f-]{36}$/);
  printId = printIdFromUrl(page.url());
});

test("admin drags the card to Printing; history, ntfy and mom's live bell follow", async ({ browser }) => {
  await fetch(`${NTFY_URL}/__requests`, { method: "DELETE" });

  // Mom keeps the board open so the bell can update without a reload.
  const momPage = await (await contextFor(browser, mom)).newPage();
  const streamOpen = momPage.waitForResponse((r) => r.url().endsWith("/api/events"));
  await momPage.goto("/");
  await streamOpen;
  await expect(momPage.getByRole("button", { name: "Notifications" })).toBeVisible();

  const admin = await (await contextFor(browser, ADMIN)).newPage();
  await admin.setViewportSize({ width: 1600, height: 900 });
  await admin.goto("/");
  await expect(column(admin, "Backlog").locator("article", { hasText: TITLE })).toBeVisible();
  await dragCard(admin, TITLE, "Printing");
  await expect(column(admin, "Printing").locator("article", { hasText: TITLE })).toBeVisible();
  await admin.reload();
  await expect(column(admin, "Printing").locator("article", { hasText: TITLE })).toBeVisible();

  await admin.goto(`/prints/${printId}`);
  await expect(admin.getByText("Moved: Backlog → Printing")).toBeVisible();

  await expect
    .poll(async () => (await ntfyRequests()).some((r) => r.body.topic === momTopic && JSON.stringify(r.body).includes(TITLE)))
    .toBe(true);

  await expect(momPage.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible();
  await momPage.getByRole("button", { name: /Notifications/ }).click();
  await expect(momPage.getByRole("link", { name: new RegExp(`moved "${TITLE}"`) })).toBeVisible();
});

test("mom edits the color and the history shows the change", async ({ browser }) => {
  const page = await (await contextFor(browser, mom)).newPage();
  await page.goto(`/prints/${printId}/edit`);
  await page.getByLabel("Color", { exact: true }).fill("red");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForURL(`**/prints/${printId}`);
  await expect(page.getByText("Color: black → red")).toBeVisible();
});

test("admin asks a question; mom's comment answers it and clears the flag", async ({ browser }) => {
  const admin = await (await contextFor(browser, ADMIN)).newPage();
  await admin.goto(`/prints/${printId}`);
  await admin.getByRole("button", { name: "Needs info" }).click();
  await admin.getByLabel("What do you need to know?").fill("Which finish do you want?");
  await admin.getByRole("button", { name: "Ask" }).click();
  await expect(admin.getByRole("status")).toContainText("Which finish do you want?");

  const mp = await (await contextFor(browser, mom)).newPage();
  await mp.goto(`/prints/${printId}`);
  await expect(mp.getByRole("status")).toContainText("Which finish do you want?");
  await mp.getByLabel("Add a comment").fill("Matte please");
  await mp.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(mp.getByText("Matte please")).toBeVisible();
  await expect(mp.getByRole("status")).toHaveCount(0);
  await expect(mp.getByText(/answered the question/)).toBeVisible();
});

test("reprint puts a copy in Backlog", async ({ browser }) => {
  const admin = await (await contextFor(browser, ADMIN)).newPage();
  await admin.setViewportSize({ width: 1600, height: 900 });
  await admin.goto(`/prints/${printId}`);
  await admin.getByRole("button", { name: "Reprint" }).click();
  await admin.waitForURL((u) => /\/prints\/[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.includes(printId));
  await admin.goto("/");
  await expect(column(admin, "Backlog").locator("article", { hasText: TITLE })).toHaveCount(1);
  await expect(column(admin, "Printing").locator("article", { hasText: TITLE })).toHaveCount(1);
});

test("a done print older than the archive window is swept to the archive and can be restored", async ({ browser }) => {
  const admin = await (await contextFor(browser, ADMIN)).newPage();
  await admin.setViewportSize({ width: 1600, height: 900 });
  await admin.goto("/");
  await dragCard(admin, TITLE, "Done"); // grabs the first matching card (Backlog copy comes first)
  await expect(column(admin, "Done").locator("article", { hasText: TITLE })).toBeVisible();

  // Pretend the print finished 20 days ago (the default window is 14 days).
  await withDb((sql) => sql`update prints set completed_at = now() - interval '20 days' where id in (select p.id from prints p join board_columns c on c.id = p.column_id where c.is_done and p.title = ${TITLE})`);

  await admin.goto("/");
  await expect(column(admin, "Done").locator("article", { hasText: TITLE })).toHaveCount(0);

  await admin.goto("/archive");
  const row = admin.getByRole("row", { name: new RegExp(TITLE) });
  await expect(row).toHaveCount(1);

  await row.getByRole("button", { name: `Restore ${TITLE}` }).click();
  await expect(admin.getByRole("row", { name: new RegExp(TITLE) })).toHaveCount(0);
  await admin.goto("/");
  await expect(column(admin, "Done").locator("article", { hasText: TITLE })).toHaveCount(1);
  // still there on the next load: restoring restarted the archive timer
  await admin.reload();
  await expect(column(admin, "Done").locator("article", { hasText: TITLE })).toHaveCount(1);
});
