import { test, expect } from "@playwright/test";

test.describe("English / Tamil switch", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem("cookie-consent-v1", "essential"); localStorage.setItem("bcp-offer-v1", String(Date.now() + 1e10)); } catch {} });
  });

  test("hamburger menu switches language, persists across reload and sets html lang", async ({ page, isMobile }, info) => {
    test.skip(info.project.name.includes("1440"), "desktop uses the header switch");
    await page.goto("/about/");
    await page.getByTestId("menu-toggle").click();
    const menu = page.locator("#mobile-menu");
    await expect(menu.getByRole("link", { name: "Customer Login" })).toBeVisible();
    await menu.getByTestId("menu-lang-ta").click();
    await expect(menu.getByRole("link", { name: "வாடிக்கையாளர் உள்நுழைவு" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "முகப்பு" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ta");
    await expect(menu.getByTestId("menu-lang-ta")).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "ta");
    await page.getByTestId("menu-toggle").click();
    await expect(page.locator("#mobile-menu").getByRole("link", { name: "முகப்பு" })).toBeVisible();
    await page.locator("#mobile-menu").getByTestId("menu-lang-en").click();
    await expect(page.locator("#mobile-menu").getByRole("link", { name: "Home" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("customer login page is translated", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("bcp-lang", "ta"));
    await page.goto("/account/");
    await expect(page.getByTestId("acct-login")).toContainText("முன்பதிவு குறிப்பு எண்");
    await expect(page.getByTestId("acct-submit")).toHaveText("என் ஆர்டரைப் பார்க்க");
    await page.getByTestId("acct-submit").click();
    await expect(page.getByText("உங்கள் முன்பதிவு குறிப்பு எண்ணையோ மொபைல் எண்ணையோ உள்ளிடுங்கள்.")).toBeVisible();
  });

  test("desktop header has the switch", async ({ page }, info) => {
    test.skip(!info.project.name.includes("1440"), "desktop only");
    await page.goto("/about/");
    await page.getByTestId("hdr-lang-ta").click();
    await expect(page.getByRole("navigation", { name: "முதன்மை" }).getByRole("link", { name: "முகப்பு" })).toBeVisible();
  });
});
