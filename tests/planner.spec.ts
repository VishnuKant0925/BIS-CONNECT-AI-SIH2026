import { expect, test } from "@playwright/test";

test("certification planner from tile to download", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (line) => {
    if (line.type() === "error") errors.push(line.text());
  });
  await page.goto("/");
  await page.locator(".tile").filter({ hasText: "Certification" }).click();
  await page.getByRole("textbox", { name: "Product to certify" }).fill("pressure cooker");
  await page.getByRole("button", { name: /Household pressure cooker/ }).click();
  await expect(page.getByRole("heading", { name: /Scheme I · ISI/ })).toBeVisible();
  await expect(page.locator(".step")).toHaveCount(12);
  await page.getByRole("checkbox").first().check();
  await expect(page.getByText("1/12 steps checked")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download plan" }).click();
  expect((await download).suggestedFilename()).toBe("BIS-certification-plan-I260.txt");
  await page.locator("select").first().selectOption("abroad");
  await expect(page.getByRole("heading", { name: /FMCS/ }).first()).toBeVisible();
  await page.getByText("हिन्दी").click();
  await expect(page.getByRole("heading", { name: /विदेशी निर्माता मार्ग/ })).toBeVisible();
  await page.screenshot({ path: "test-results/planner.png", fullPage: true });
  expect(errors).toEqual([]);
});
test("conversation keeps earlier answers, related entries and planner link", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Bike helmet", exact: true }).click();
  await page.getByText("Related standards").click({ timeout: 15000 });
  await expect(page.getByText("Industrial safety helmet")).toBeVisible();
  await page.getByRole("button", { name: "Is certification compulsory?" }).click();
  await expect(page.getByText("Check the order and its dates")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".turn")).toHaveCount(1);
  await page.locator(".turn summary").click();
  await expect(page.locator(".turn .source").first()).toBeVisible();
  await page.screenshot({ path: "test-results/conversation.png", fullPage: true });
  // Changing language repeats the question. It must not add a turn.
  await page.getByText("हिन्दी").click();
  await expect(page.getByRole("button", { name: "प्रमाणन की योजना" })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.locator(".turn")).toHaveCount(1);
  await page.getByRole("button", { name: "प्रमाणन की योजना" }).click();
  await expect(page.locator(".step")).toHaveCount(12);
  await page.getByRole("button", { name: "नया प्रश्न" }).click();
  await expect(page.locator(".turn")).toHaveCount(0);
});
test("scheme filter and header fit every width", async ({ page }) => {
  await page.goto("/");
  for (const width of [360, 768, 901, 1000, 1081, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      String(width),
    ).toBeLessThanOrEqual(0);
    const box = await page.locator(".lang").boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 9999), String(width)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("navigation").getByText("Standards").click();
  await page.getByLabel("Browse by scheme").selectOption("II");
  await expect(page.locator(".result").first()).toContainText("Scheme II");
  await page.screenshot({ path: "test-results/scheme.png" });
});
test("reviewer sees topic counts", async ({ page }) => {
  await page.route("**/api/admin", (r) =>
    r.fulfill({
      json: {
        actor: "reviewer",
        sources: [],
        drafts: [],
        issues: [],
        audit: [],
        insights: [{ intent: "lab", total: 7, limited: 5, clarify: 1, reported: 2 }],
      },
    }),
  );
  await page.goto("/review");
  await page.getByLabel("Access key").fill("synthetic");
  await page.getByRole("button", { name: "Open review queue" }).click();
  await expect(page.getByRole("row", { name: "lab 7 5 1 2" })).toBeVisible();
});
