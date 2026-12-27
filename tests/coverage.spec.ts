import { expect, test } from "@playwright/test";

test("lab finder from an answer, with filters and pages", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (line) => {
    if (line.type() === "error") errors.push(line.text());
  });
  await page.goto("/");
  await page.getByRole("textbox", { name: "Ask BIS Connect" }).fill("pressure cooker testing lab");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Current LIMS entries")).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Open lab finder" }).click();
  await expect(page.getByRole("heading", { name: "Laboratories for IS 2347:2017" })).toBeVisible();
  const sites = page.locator(".labSite");
  await expect(sites).toHaveCount(10);
  const first = await sites.first().innerText();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(sites.first()).not.toHaveText(first);
  await page.getByLabel("State").selectOption("Haryana");
  await expect(sites.first()).toContainText("Haryana");
  await page.screenshot({ path: "test-results/labs.png", fullPage: true });
  await page.getByRole("button", { name: "Choose another product" }).click();
  await page.getByRole("textbox", { name: "Product to test" }).fill("IS 999999");
  await page.getByRole("button", { name: /Check lab entries for/ }).click();
  await expect(page.getByText("We have no collected entry for this standard.")).toBeVisible();
  expect(errors).toEqual([]);
});
test("product groups, Scheme X and order changes in both languages", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("हिन्दी").click();
  await page.locator(".tile").filter({ hasText: "मानक खोजें" }).click();
  await page.getByLabel("उत्पाद समूह").selectOption("footwear");
  await expect(page.locator(".result").first()).toContainText(/जूते|चप्पल|सैंडल|बूट|तले/);
  await page.getByText("आने वाले और समाप्त आदेश").click();
  await expect(page.locator(".changes li")).toHaveCount(83);
  await page.screenshot({ path: "test-results/changes.png", fullPage: true });
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByText("English").click();
  await page.getByLabel("Product group").selectOption("");
  await page.getByLabel("Browse by scheme").selectOption("X");
  await expect(page.locator(".result")).toHaveCount(8);
});
test("Scheme IV and Scheme X plans", async ({ page }) => {
  await page.goto("/");
  await page.locator(".tile").filter({ hasText: "Certification" }).click();
  const product = page.getByRole("textbox", { name: "Product to certify" });
  await product.fill("transformer stampings");
  await page.getByRole("button", { name: /Transformer stampings/ }).click();
  await expect(page.getByRole("heading", { name: /Scheme IV/ })).toBeVisible();
  await page.getByRole("button", { name: "Choose another product" }).click();
  await product.fill("contactors and motor starters");
  await page.getByRole("button", { name: /Contactors and motor starters/ }).click();
  await expect(page.getByRole("heading", { name: /Scheme X/ })).toBeVisible();
  await expect(page.getByText(/technical file/i).first()).toBeVisible();
});
test("answer explains the standard and notes an ended order", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("textbox", { name: "Ask BIS Connect" });
  await box.fill("what does IS 4151 cover");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "About this standard" })).toBeVisible({
    timeout: 15000,
  });
  await page.screenshot({ path: "test-results/about.png", fullPage: true });
  await page.getByRole("button", { name: "New question" }).click();
  await box.fill("methanol");
  await page.keyboard.press("Enter");
  await expect(page.getByText("This order has ended")).toBeVisible({ timeout: 15000 });
});
