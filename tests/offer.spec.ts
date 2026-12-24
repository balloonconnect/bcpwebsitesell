import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((u: string) => ((window as unknown as { __opened: string[] }).__opened.push(String(u)), null)) as typeof window.open;
  });
  await page.goto("/about/");
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("bcp:open-offer")));
    await expect(page.getByTestId("offer-popup")).toBeVisible({ timeout: 800 });
  }).toPass({ timeout: 10000 });
});

test("offer: 5% off, WhatsApp number field, fits the viewport", async ({ page }) => {
  const d = page.getByTestId("offer-popup");
  await expect(d).toContainText("Get 5% Off");
  await expect(d.getByTestId("offer-name")).toBeFocused();
  const box = await d.boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
  // 16px input so iOS does not zoom
  expect(await d.getByTestId("offer-input").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
});

test("offer: invalid number shows an error, nothing is opened", async ({ page }) => {
  await page.getByTestId("offer-name").fill("Priya");
  await page.getByTestId("offer-input").fill("12345");
  await page.getByTestId("offer-submit").click();
  await expect(page.getByTestId("offer-error")).toContainText("10-digit");
  expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual([]);
});

test("offer: valid number opens WhatsApp to BCP with that number; shows confirmation", async ({ page }) => {
  await page.getByTestId("offer-name").fill("Priya Raman");
  await page.getByTestId("offer-input").fill("+91 98765 43210");
  await page.getByTestId("offer-updates").check();
  await page.getByTestId("offer-submit").click();
  await expect(page.getByTestId("offer-done")).toContainText("+91 98765 43210");
  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toHaveLength(1);
  expect(opened[0]).toContain("https://wa.me/917094295334?text=");
  const text = decodeURIComponent(opened[0].split("text=")[1]);
  expect(text).toContain("5% offer");
  expect(text).toContain("+91 98765 43210");
  expect(text).toContain("Priya Raman");
  expect(text).toContain("updates and offers");
});

test("offer: Escape closes it and it stays away after being dismissed", async ({ page }) => {
  await page.getByTestId("offer-input").focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("offer-popup")).toHaveCount(0);
  const stored = await page.evaluate(() => localStorage.getItem("bcp-offer-v1"));
  expect(stored).not.toBeNull();
});

test("offer: the 5% button shows on every public page, but not in the studio admin", async ({ page }) => {
  for (const path of ["/", "/collections/", "/collections/wedding/", "/about/", "/contact/", "/build-your-package/", "/account/", "/privacy/", "/terms/"]) {
    await page.goto(path);
    await expect(page.getByTestId("offer-pill"), path).toBeVisible();
  }
  await page.goto("/build-your-package/");
  await page.evaluate(() => window.dispatchEvent(new Event("bcp:open-offer")));
  await expect(page.getByTestId("offer-popup")).toBeVisible();
  await page.goto("/admin/");
  await expect(page.getByTestId("offer-pill")).toHaveCount(0);
});

test("offer: a 5% off button reopens it after closing", async ({ page }) => {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("offer-popup")).toHaveCount(0);
  await page.getByTestId("offer-pill").click();
  await expect(page.getByTestId("offer-popup")).toBeVisible();
});

test("on home the 5% pill sits above the announcement text, not over it", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(1200);
  const pill = await page.getByTestId("offer-pill").boundingBox();
  const text = await page.getByTestId("announcement").boundingBox();
  expect(pill && text && pill.y + pill.height <= text.y).toBe(true);
});

test("offer: on a short phone screen the popup scrolls to the Claim button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 });
  const d = page.getByTestId("offer-popup");
  await expect(d).toBeVisible();
  const scrollable = await d.evaluate((e) => e.scrollHeight > e.clientHeight);
  expect(scrollable).toBe(true);
  await d.evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await expect(page.getByTestId("offer-submit")).toBeInViewport();
});
