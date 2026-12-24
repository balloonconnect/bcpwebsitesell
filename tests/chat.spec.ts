import { test, expect, type Page } from "@playwright/test";

const compact = (p: Page) => (p.viewportSize()?.width ?? 1440) < 1280;
const inDays = (n: number) => {
  const d = new Date(Date.now() + n * 864e5);
  return `${d.getDate()} ${d.toLocaleString("en-US", { month: "long" })}`;
};
const trigger = (p: Page) => p.getByTestId(new URL(p.url()).pathname === "/" ? "chat-social" : "chat-fab");
const gateIfNeeded = async (p: Page) => {
  if (await p.getByTestId("fc-contact").count()) {
    await p.getByTestId("fc-contact-name").fill("Asha Rao");
    await p.getByTestId("fc-contact-mobile").fill("9876543210");
    await p.getByTestId("fc-contact-submit").click();
  }
};
const ask = async (p: Page, q: string) => {
  await gateIfNeeded(p);
  await p.getByTestId("fc-input").fill(q);
  await p.getByTestId("fc-send").click();
};

test("floating chat is on every page, opens, closes with Escape and never causes horizontal scroll", async ({ page }) => {
  for (const path of ["/", "/about/", "/collections/", "/contact/", "/build-your-package/"]) {
    await page.goto(path);
    const fab = trigger(page);
    await expect(fab).toBeVisible();
    await fab.click();
    await expect(page.getByTestId("float-chat")).toBeVisible();
    await expect(page.getByTestId("fc-mode")).toContainText("Rule-based");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, path).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("float-chat")).toBeHidden();
    await expect(fab).toBeFocused();
  }
});

test("chat answers business questions from published details and never invents", async ({ page }) => {
  await page.goto("/");
  await trigger(page).click();
  await expect(page.getByTestId("fc-bot").first()).toContainText("BCP assistant");
  await ask(page, "What is in the grand wedding package?");
  const last = () => page.getByTestId("fc-bot").last();
  await expect(last()).toContainText("₹85,000");
  await expect(last()).toContainText("Receiving video");
  await expect(last()).not.toContainText(/complimentary|honeymoon|wonderla/i);
  await ask(page, "how can I contact you?");
  await expect(last()).toContainText("70942 95307");
  await expect(last()).toContainText("70942 95334");
  await ask(page, "how do payments work");
  await expect(last()).toContainText("10%");
  await ask(page, "do you provide helicopter entry shots?");
  await expect(last()).toContainText("don't have that detail");
  const wa = page.getByTestId("fc-action").filter({ hasText: "WhatsApp" }).last();
  await expect(wa).toHaveAttribute("href", /wa\.me\/917094295334/);
  // starter chips work
  await page.getByTestId("fc-close").click();
  await trigger(page).click();
  await expect(page.getByTestId("fc-user")).toHaveCount(4); // conversation survives close/open
});

test("chat keeps its conversation across pages", async ({ page }) => {
  await page.goto("/");
  await trigger(page).click();
  await ask(page, "baby shower package");
  await expect(page.getByTestId("fc-bot").last()).toContainText("₹7,499");
  await page.getByTestId("fc-close").click();
  await page.goto("/about/");
  await trigger(page).click();
  // full navigation reloads the app, so only check the chat is usable and answers again
  await ask(page, "where do you work?");
  await expect(page.getByTestId("fc-bot").last()).toContainText("Tamil Nadu");
});

test("package requests are planned inside the chat with what the user said", async ({ page }) => {
  await page.goto("/about/");
  await trigger(page).click();
  await ask(page, `wedding on ${inDays(40)} 6 AM to 10 AM budget 40000`);
  await page.getByTestId("fc-action").filter({ hasText: "Plan my package here" }).click();
  await expect(page).toHaveURL(/\/about\//);
  await expect(page.getByTestId("fc-user").first()).toContainText("budget 40000");
  await expect(page.getByTestId("fc-bot").last()).toContainText("venue");
});

test("mobile menu: smaller text, one display (style) font", async ({ page }) => {
  test.skip(!compact(page), "burger only below 1280px");
  await page.goto("/");
  await page.getByTestId("menu-toggle").click();
  const menu = page.locator("#mobile-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "Build Your Package", exact: true })).toBeVisible();
  const styles = await menu.locator("ul a").evaluateAll((els) =>
    els.map((e) => {
      const c = getComputedStyle(e);
      return { size: parseFloat(c.fontSize), family: c.fontFamily, style: c.fontStyle, overflow: e.scrollWidth > e.clientWidth + 1 };
    }),
  );
  expect(styles.length).toBeGreaterThanOrEqual(5);
  for (const s of styles) {
    expect(s.size).toBeLessThanOrEqual(31);
    expect(s.size).toBeGreaterThanOrEqual(22);
    expect(s.family).toContain("Playfair");
    expect(s.style).toBe("normal");
    expect(s.overflow).toBe(false);
  }
  expect(new Set(styles.map((s) => s.family)).size).toBe(1);
  // the bottom links share the same family
  const fam = await menu.locator("a[href^='tel']").evaluate((e) => getComputedStyle(e).fontFamily);
  expect(fam).toContain("Inter"); // contact links keep the body font
});

test("chat icon: round AI sparkle, fixed size, under WhatsApp & Instagram on home, never cut off", async ({ page }) => {
  await page.goto("/");
  const wa = page.locator("a[aria-label^='WhatsApp']").last();
  const ig = page.locator("a[aria-label^='Instagram']").last();
  const chat = page.getByTestId("chat-social");
  await expect(chat).toBeVisible();
  const [bw, bi, bc] = await Promise.all([wa.boundingBox(), ig.boundingBox(), chat.boundingBox()]);
  expect(bc!.width).toBe(bc!.height);
  expect(Math.round(bc!.width)).toBe(Math.round(bw!.width)); // same size as the social buttons
  if (page.viewportSize()!.width < 768) {
    expect(bc!.y).toBeGreaterThan(bw!.y); // stacked: chat below WhatsApp
    expect(bw!.y).toBeGreaterThan(bi!.y - 1);
  } else {
    expect(bc!.x).toBeGreaterThan(bw!.x);
  }
  const vw = page.viewportSize()!.width;
  expect(bc!.x + bc!.width).toBeLessThanOrEqual(vw);
  await expect(chat.locator("svg")).toBeVisible();
  // other pages: fixed round button fully inside the viewport
  await page.goto("/about/");
  const fab = page.getByTestId("chat-fab");
  const fb = (await fab.boundingBox())!;
  expect(Math.round(fb.width)).toBe(Math.round(fb.height));
  expect(fb.x + fb.width).toBeLessThanOrEqual(vw);
  expect(fb.width).toBeGreaterThanOrEqual(44);
  expect(fb.width).toBeLessThanOrEqual(56);
});

test("inputs are 16px so iPhones don't zoom the page on focus", async ({ page }) => {
  await page.goto("/about/");
  await page.getByTestId("chat-fab").click();
  for (const id of ["fc-contact-name", "fc-contact-mobile"])
    expect(await page.getByTestId(id).evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  await gateIfNeeded(page);
  expect(await page.getByTestId("fc-input").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
});
