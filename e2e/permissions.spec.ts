import { expect, test } from "@playwright/test";
import { ADMIN, account, card, contextFor, createMember, printIdFromUrl, tinyPng } from "./helpers";

test.describe.configure({ mode: "serial" });

const dad = account("dad");
const sis = account("sis");
let printId = "";
let thumbSrc = "";

test("admin creates dad, who cannot move cards by default", async ({ browser }) => {
  const admin = await (await contextFor(browser, ADMIN)).newPage();
  await createMember(admin, dad);
  await createMember(admin, sis);
  const row = admin.locator("li", { hasText: `@${dad.username}` });
  await expect(row.getByLabel("Move cards on the board")).not.toBeChecked();
  await expect(row.getByLabel("Edit own prints")).toBeChecked();
});

test("dad starts with an empty board and adds a print with a size table and a photo", async ({ browser }) => {
  const page = await (await contextFor(browser, dad)).newPage();
  await page.goto("/");
  await expect(page.locator('section[aria-label="Backlog"]')).toBeVisible();
  await expect(page.locator("article")).toHaveCount(0);

  await page.getByRole("button", { name: "New print" }).click();
  await page.getByLabel("Title").fill("Hanger set");
  await page.getByRole("button", { name: /Need multiple sizes/ }).click();
  await page.getByRole("button", { name: "Edit columns" }).click();
  await page.getByRole("button", { name: "Add column" }).click();
  await page.getByLabel("Column 1 name").fill("Length");
  await page.getByLabel("Column 1 unit").fill("mm");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Add row" }).click();
  await page.getByRole("button", { name: "Add row" }).click();
  await page.getByLabel("Length, row 1").fill("40");
  await page.getByLabel("Quantity, row 1").fill("3");
  await page.getByLabel("Quantity, row 1").blur();
  await page.getByLabel("Length, row 2").fill("60");
  await page.getByLabel("Quantity, row 2").fill("2");
  await page.getByLabel("Quantity, row 2").blur();
  await expect(page.getByText("Total: 5 pieces")).toBeVisible();
  await page.getByLabel("Add files").setInputFiles({ name: "hanger.png", mimeType: "image/png", buffer: await tinyPng() });
  await page.getByRole("button", { name: "Create print" }).click();

  await page.waitForURL(/\/prints\/[0-9a-f-]{36}$/);
  printId = printIdFromUrl(page.url());
  await expect(page.getByRole("heading", { name: "Hanger set" })).toBeVisible();
  await expect(page.getByRole("img", { name: "hanger.png" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "40" })).toBeVisible();
  await expect(page.getByText("0 of 5 printed").first()).toBeVisible();
});

test("dad's card has no drag handle and no move menu", async ({ browser }) => {
  const page = await (await contextFor(browser, dad)).newPage();
  await page.goto("/");
  const c = card(page, "Hanger set");
  await expect(c).toBeVisible();
  await expect(c).toContainText("0/5");
  await expect(c.getByRole("button", { name: "Drag to move" })).toHaveCount(0);
  await expect(c.getByRole("button", { name: "Move to…" })).toHaveCount(0);
  const img = c.locator("img");
  await expect(img).toBeVisible();
  thumbSrc = (await img.getAttribute("src"))!;
  expect(thumbSrc).toContain("/api/attachments/");
});

test("admin sees dad's card with the requester's name", async ({ browser }) => {
  const page = await (await contextFor(browser, ADMIN)).newPage();
  await page.goto("/");
  const c = card(page, "Hanger set");
  await expect(c).toBeVisible();
  await expect(c).toContainText(dad.name);
  await expect(c.getByRole("button", { name: "Drag to move" })).toBeVisible();
});

test("another member gets 404 for dad's print page and its photo", async ({ browser }) => {
  const ctx = await contextFor(browser, sis);
  const page = await ctx.newPage();
  const res = await page.goto(`/prints/${printId}`);
  expect(res?.status()).toBe(404);
  await expect(page.getByText("Hanger set")).toHaveCount(0);
  await expect(page.getByText("Sizes")).toHaveCount(0);

  const edit = await page.goto(`/prints/${printId}/edit`);
  expect(edit?.status()).toBe(404);

  expect((await ctx.request.get(thumbSrc)).status()).toBe(404);
  expect((await ctx.request.get(thumbSrc.replace("?variant=thumb", ""))).status()).toBe(404);

  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(0);

  const dadCtx = await contextFor(browser, dad);
  expect((await dadCtx.request.get(thumbSrc)).status()).toBe(200);
});

test("a member cannot open the admin pages", async ({ browser }) => {
  const page = await (await contextFor(browser, dad)).newPage();
  const res = await page.goto("/admin/users");
  expect(res?.status()).toBe(404);
});
