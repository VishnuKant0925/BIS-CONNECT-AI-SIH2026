import { expect, test } from "@playwright/test";

test("nonce rotates, diagnostics survive proxy and internal endpoints stay private", async ({
  request,
}) => {
  const first = await request.get("/");
  const second = await request.get("/");
  const csp = first.headers()["content-security-policy"] ?? "";
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(await first.text()).toContain('nonce="' + nonce + '"');
  expect(csp).not.toContain("unsafe-eval");
  expect(second.headers()["content-security-policy"]).not.toBe(csp);
  const coverage = await request.get("/api/coverage");
  expect(await coverage.json()).toMatchObject({ products: 251, guides: 24 });
  expect(coverage.headers()["x-request-id"]).toBeTruthy();
  expect(coverage.headers()["cache-control"]).toContain("no-store");
  for (const path of ["metrics", "health/ready"])
    expect((await request.get("/api/" + path)).status()).toBe(404);
  const denied = await request.post("/api/private/start", {
    headers: { origin: "https://elsewhere.invalid" },
    data: {},
  });
  expect(denied.status()).toBe(403);
  const large = await request.post("/api/ask", { data: { text: "a".repeat(8200) } });
  expect(large.status()).toBe(413);
});

test("coverage is keyboard accessible, bilingual and degrades without stale counts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Coverage & limits" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("251");
  await expect(dialog.getByRole("link")).toHaveAttribute("href", "https://www.bis.gov.in/");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.route("**/api/coverage", (r) => r.fulfill({ status: 503 }));
  await trigger.click();
  await expect(dialog).toContainText("Current coverage is unavailable");
  await expect(dialog).not.toContainText("251");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.getByText("हिन्दी").click();
  await page.getByRole("button", { name: "दायरा और सीमाएँ" }).click();
  await expect(dialog).toContainText("जानकारी उपलब्ध नहीं है");
});
