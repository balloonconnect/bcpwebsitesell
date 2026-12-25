import { test, expect } from "@playwright/test";

test.describe("studio setup wizard", () => {
  test("is not indexed and shows what is missing", async ({ page }) => {
    await page.goto("/setup/");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { name: "Set up a new studio" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("to fix");
    await expect(page.getByLabel("Studio settings JSON")).toHaveCount(0);
  });

  test("a filled form produces settings, and ticking accounts keeps count", async ({ page }) => {
    await page.goto("/setup/");
    await page.getByLabel("Studio name").fill("Lens House");
    await expect(page.getByLabel("Short name (used in the web address)")).toHaveValue("lens-house");
    await page.getByLabel("Owner name").fill("Anita R");
    await page.getByLabel("Phone", { exact: true }).fill("98765 43210");
    await page.getByLabel("WhatsApp number with country code").fill("919876543210");
    await page.getByLabel("Public contact email").fill("hello@lens.example");
    await page.getByLabel("Address or city").fill("Madurai");
    await page.getByLabel("Places you shoot in (comma separated)").fill("Madurai, Trichy");
    await page.getByLabel("Site address").fill("https://lens.example");
    await page.getByLabel("UPI ID").fill("lens@okbank");
    const box = page.getByLabel("Studio settings JSON");
    await expect(box).toBeVisible();
    const json = JSON.parse(await box.inputValue());
    expect(json).toMatchObject({ slug: "lens-house", name: "Lens House", serviceAreas: ["Madurai", "Trichy"], upi: { id: "lens@okbank", payee: "Lens House" } });
    await page.getByRole("checkbox").first().check();
    await expect(page.getByRole("heading", { name: /2\. Accounts/ })).toContainText("1 of 9");
    await page.reload();
    await expect(page.getByLabel("Studio name")).toHaveValue("Lens House");
  });

  test("does not overflow the screen", async ({ page }) => {
    await page.goto("/setup/");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
});
