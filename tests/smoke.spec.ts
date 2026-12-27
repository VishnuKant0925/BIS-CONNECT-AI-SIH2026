import { expect, test } from "@playwright/test";
test("toy clarification, changed product and issue report", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (line) => {
    if (line.type() === "error") errors.push(line.text());
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({ path: "test-results/home.png", caret: "initial", fullPage: true });
  await page.getByRole("button", { name: "Wooden toy safety" }).click();
  await page.getByRole("button", { name: "Non-electric toy", exact: true }).click();
  await expect(page.getByText("IS 9873 (Part 1):2019", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Battery-powered toy" }).click();
  await expect(page.getByText("IS 15644", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Report an issue", exact: true }).click();
  await page.getByText("Unclear").click();
  await expect(page.getByText(/Your report/)).toBeVisible();
  expect(errors).toEqual([]);
});
test("Hindi and catalogue", async ({ page }) => {
  await page.goto("/");
  await page.getByText("हिन्दी").click();
  await page.getByText("सोने का HUID जाँचें").click();
  await expect(page.getByRole("heading", { name: "Verify HUID" })).toBeVisible();
  await page.getByText("English").click();
  await expect(page.getByText("Check a gold hallmark")).toBeVisible();
  await page.getByRole("navigation").getByText("Standards").click();
  await page.getByRole("textbox").fill("IS 9873 (Part 1):2025");
  await expect(page.locator(".result")).toHaveCount(1);
});
test("sample lab coverage", async ({ page }) => {
  await page.goto("/");
  await page.locator(".tile").filter({ hasText: "Testing labs" }).click();
  await expect(page.getByText(/Eko Pro Engineers/)).toBeVisible();
  await page.getByText("Open fictional lab demo").click();
  await expect(page.locator(".result").first()).toContainText("Example West");
  await page.locator("select").first().selectOption("2019");
  await expect(page.locator(".result").first()).toContainText("Example East");
});
test("private classifier, unsupported evidence and review access", async ({ request }) => {
  const response = await request.post("/api/ask", { data: { text: "student programmes" } });
  expect((await response.json()).route).toBe("classifier");
  const clause = await request.post("/api/ask", { data: { text: "IS 9873 clause 9" } });
  expect((await clause.json()).status).toBe("limited");
  expect((await request.get("/api/admin")).status()).toBe(401);
});
test("phone can navigate without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.screenshot({ path: "test-results/mobile.png", caret: "initial", fullPage: true });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("navigation").getByText("Consumer help").click();
  await page.getByText("Prepare a complaint").click();
  await expect(page.getByText("Prepare a BIS complaint")).toBeVisible();
});
test("retrieved BIS listing and supported follow-up", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Bike helmet", exact: true }).click();
  await expect(page.locator(".result").first()).toContainText("IS 4151:2015", { timeout: 15000 });
  await expect(page.locator(".source").first()).toContainText("Item 327");
  await expect(page.locator(".source").first()).toHaveAttribute(
    "href",
    /bis.gov.in.*certification\/scheme-1\//,
  );
  await page.screenshot({ path: "test-results/grounded.png", fullPage: true });
  await page.getByRole("button", { name: "Is certification compulsory?" }).click();
  await expect(page.getByText("Check the order and its dates")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".result").first()).toContainText("IS 4151:2015");
});
test("mobile search, pagination and unsupported edition", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("navigation").getByText("Standards").click();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Selected records · Page 2")).toBeVisible();
  await page.getByRole("button", { name: "लैपटॉप" }).click();
  await expect(page.locator(".result").first()).toContainText("IS/IEC 62368");
  await expect(page.locator(".result").first()).toContainText("Item 2");
  await page.screenshot({ path: "test-results/catalogue.png", fullPage: true });
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("textbox").fill("IS 4151:2016");
  await expect(page.getByText("No match in the pilot collection.")).toBeVisible();
});
test("verified passkey, private product, export, sign out and deletion", async ({
  page,
  context,
}) => {
  const client = await context.newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto("http://localhost:3000/");
  await page.getByRole("button", { name: "Bike helmet", exact: true }).click();
  await page.getByText("Save a variant or export a preparation sheet").click({ timeout: 16000 });
  await page.getByRole("button", { name: "Create passkey" }).click();
  const variant = page.getByRole("textbox", { name: "Variant name" });
  await expect(variant).toBeVisible({ timeout: 10000 });
  await variant.fill("Commuter A");
  await page.getByRole("button", { name: "Save private case" }).click();
  await expect(page.getByText("Commuter A", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export sheet" }).click();
  expect((await download).suggestedFilename()).toContain("I327");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Commuter A", { exact: true })).toHaveCount(0);
  await page.getByRole("navigation").getByText("My cases").click();
  await page.getByRole("button", { name: "Sign in with passkey" }).click();
  await expect(page.getByText("Commuter A", { exact: true })).toBeVisible({ timeout: 10000 });
  page.on("dialog", async (d) => d.accept());
  await page.getByRole("button", { name: "Delete case" }).click();
  await expect(page.getByText("Commuter A", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("button", { name: "Create passkey" })).toBeVisible();
});
test("complaint details stay local", async ({ page }) => {
  const observed: string[] = [];
  page.on("request", (r) => observed.push(r.url() + (r.postData() ?? "")));
  await page.goto("/");
  await page.getByRole("navigation").getByText("Consumer help").click();
  await page.getByText("Write a complaint on this device").click();
  await page.getByPlaceholder("Product and model").fill("_private_draft_");
  await page.getByPlaceholder("What happened and when?").fill("private-issue-123");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download draft" }).click();
  expect((await download).suggestedFilename()).toBe("consumer-draft.txt");
  await page.getByRole("button", { name: "Clear draft" }).click();
  await expect(page.getByPlaceholder("Product and model")).toHaveValue("");
  expect(observed.join(" ")).not.toMatch(/_private_draft_|private-issue-123/);
});
test("keyboard-only guidance with slow delivery and large text", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 1000 });
  await page.route("**/api/ask", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await page.goto("/");
  await page.addStyleTag({ content: "html { zoom: 2 }" });
  const topic = page.getByRole("button", { name: "Two factories, one licence?" });
  await expect(topic).toBeVisible();
  for (let i = 0; i < 30 && !(await topic.evaluate((el) => document.activeElement === el)); i++)
    await page.keyboard.press("Tab");
  await expect(topic).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/one application per manufacturing location/)).toBeVisible();
  const proof = page.getByRole("link", { name: /Q11/ }).first();
  await expect(proof).toHaveAttribute(
    "href",
    /www\.bis\.gov\.in\/product-certification\/product-certification-faq/,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
});
