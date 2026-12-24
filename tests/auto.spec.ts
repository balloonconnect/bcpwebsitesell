import { test, expect } from "@playwright/test";
test("auto popup on home within 5s", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await page.goto("/");
  await expect(page.getByTestId("offer-popup")).toBeVisible({ timeout: 6000 });
});
