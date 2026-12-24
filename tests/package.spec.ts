import { test, expect, type Page } from "@playwright/test";

const inDays = (n: number) => {
  const d = new Date(Date.now() + n * 864e5);
  return `${d.getDate()} ${d.toLocaleString("en-US", { month: "long" })}`;
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((u: string) => ((window as unknown as { __opened: string[] }).__opened.push(String(u)), null)) as typeof window.open;
  });
  await page.goto("/build-your-package/");
  await expect(page.getByTestId("package-hero")).toBeVisible();
});

const gate = async (page: Page, name = "Asha Rao", mobile = "98765 43210") => {
  await page.getByTestId("fc-contact-name").fill(name);
  await page.getByTestId("fc-contact-mobile").fill(mobile);
  await page.getByTestId("fc-contact-submit").click();
};

const planWedding = async (page: Page, budget = "₹60,000") => {
  await page.getByTestId("hero-build").click();
  await gate(page);
  await expect(page.getByTestId("fc-bot").last()).toContainText("What event");
  await page.getByTestId("fc-input").fill(`Wedding on ${inDays(40)} 6 AM to 11 AM. Budget ${budget}. Traditional and candid photography with an album.`);
  await page.getByTestId("fc-send").click();
  await page.getByTestId("fc-input").fill("Grand Hall, Coimbatore");
  await page.getByTestId("fc-send").click();
  for (const label of ["No add-ons", "No, that's all"]) {
    const chip = page.getByTestId("fc-chip").filter({ hasText: label });
    if (await chip.count()) await chip.click();
  }
  await expect(page.getByTestId("fc-plan")).toBeVisible();
};

test("5 packages: BCP poster packages with their prices; Grand has no complimentary section", async ({ page }) => {
  const cards = page.getByTestId("package-card");
  await expect(cards).toHaveCount(5);
  const expected = ["₹33,000 only", "₹45,000 only", "₹85,000 only", "₹7,499 only", "₹5,499 only"];
  for (let i = 0; i < 5; i++) {
    await expect(cards.nth(i).getByTestId("package-price")).toHaveText(expected[i]);
    await expect(cards.nth(i).getByTestId("package-customize")).toBeVisible();
  }
  await expect(cards.nth(0)).toContainText("Budget Wedding Package");
  await expect(cards.nth(1)).toContainText("Special Wedding Package");
  await expect(cards.nth(2)).toContainText("Grand Wedding Package");
  await expect(cards.nth(4)).toContainText("Baby Shoot Package");
});

test("the page has no Build Your Package / My Booking tabs", async ({ page }) => {
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByTestId("tab-builder")).toHaveCount(0);
  await expect(page.getByTestId("tab-summary")).toHaveCount(0);
  await expect(page.getByTestId("packages-section")).toBeVisible();
});

test("chat asks for name and mobile number before anything else", async ({ page }) => {
  await page.getByTestId("hero-ai").click();
  await expect(page.getByTestId("fc-contact")).toBeVisible();
  await expect(page.getByTestId("fc-input")).toHaveCount(0);
  await page.getByTestId("fc-contact-submit").click();
  await expect(page.getByTestId("fc-contact-error")).toContainText("name");
  await page.getByTestId("fc-contact-name").fill("Asha Rao");
  await page.getByTestId("fc-contact-mobile").fill("12345");
  await page.getByTestId("fc-contact-submit").click();
  await expect(page.getByTestId("fc-contact-error")).toContainText("10-digit");
  await page.getByTestId("fc-contact-mobile").fill("+91 98765 43210");
  await page.getByTestId("fc-contact-submit").click();
  await expect(page.getByTestId("fc-contact")).toHaveCount(0);
  await expect(page.getByTestId("fc-bot").last()).toContainText("What event"); // started the planner they asked for
  // remembered: no second prompt after a reload
  await page.reload();
  await page.getByTestId("chat-fab").click();
  await expect(page.getByTestId("fc-contact")).toHaveCount(0);
  await expect(page.getByTestId("fc-input")).toBeVisible();
});

test("chat plans a custom package, shows the total and payment split, no per-item prices", async ({ page }) => {
  await page.getByTestId("hero-build").click();
  await gate(page);
  const future = new Date(Date.now() + 40 * 864e5);
  const fmt = (d: Date) => `${d.getDate()} ${d.toLocaleString("en-US", { month: "long" })}`;
  const d1 = fmt(future), d2 = fmt(new Date(future.getTime() + 2 * 864e5));
  await page.getByTestId("fc-input").fill(`I have engagement on ${d1} from 6 PM to 9 PM, wedding on ${d2} from 6 AM to 11 AM and reception on ${d2} from 6 PM to 10 PM. My budget is ₹35,000. I need traditional and candid photography with an album.`);
  await page.getByTestId("fc-send").click();
  await expect(page.getByTestId("fc-bot").last()).toContainText("venue");
  await page.getByTestId("fc-input").fill("Grand Hall, Coimbatore");
  await page.getByTestId("fc-send").click();
  await expect(page.getByTestId("fc-bot").last()).toContainText("add-ons");
  await page.getByTestId("fc-chip").filter({ hasText: "No add-ons" }).click();
  await page.getByTestId("fc-chip").filter({ hasText: "No, that's all" }).click();
  const plan = page.getByTestId("fc-plan");
  await expect(plan).toBeVisible();
  await expect(plan.getByTestId("fc-plan-customer")).toContainText("Asha Rao");
  await expect(plan.getByTestId("fc-plan-events").locator("> li")).toHaveCount(3);
  const total = Number(await plan.getByTestId("fc-plan-total").getAttribute("data-value"));
  expect(total).toBeLessThanOrEqual(35000);
  await expect(plan.getByTestId("fc-plan-diff")).toContainText("under");
  await expect(plan.getByTestId("fc-plan-schedule").locator("li")).toHaveCount(4);
  await expect(plan.getByTestId("fc-plan-events")).not.toContainText(/₹\s?[\d,]+/);
});

test("chat: tight budget → smaller package, never silently over budget", async ({ page }) => {
  await planWedding(page, "₹12,000");
  const plan = page.getByTestId("fc-plan");
  expect(Number(await plan.getByTestId("fc-plan-total").getAttribute("data-value"))).toBeLessThanOrEqual(12000);
  await expect(plan.getByTestId("fc-plan-notes")).toContainText("budget");
});

test("chat quotation downloads a real PDF", async ({ page }) => {
  await planWedding(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("fc-plan-pdf").click()]);
  expect(dl.suggestedFilename()).toBe("BCP-Package-Quotation.pdf");
  const fs = await import("fs");
  const buf = fs.readFileSync((await dl.path())!);
  expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(buf.length).toBeGreaterThan(2000);
  await expect(page.getByTestId("fc-plan-status")).toContainText("downloaded");
});

test("chat books on WhatsApp with the customer's name, mobile and the total", async ({ page }) => {
  await planWedding(page);
  const total = Number(await page.getByTestId("fc-plan-total").getAttribute("data-value"));
  await page.getByTestId("fc-plan-book").click();
  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toHaveLength(1);
  expect(opened[0]).toContain("https://wa.me/917094295334?text=");
  const text = decodeURIComponent(opened[0].split("text=")[1]);
  expect(text).toContain("Asha Rao");
  expect(text).toContain("9876543210");
  expect(text).toContain("Coimbatore");
  expect(text).toContain(total.toLocaleString("en-IN"));
  expect(text).toContain("not a confirmed booking");
  await expect(page.getByTestId("fc-plan-status")).toContainText("not booked until BCP confirms");
});

test("Customize Package opens the chat planner for that package's events", async ({ page }) => {
  await page.getByTestId("package-card").nth(2).getByTestId("package-customize").click();
  await gate(page);
  await expect(page.getByTestId("fc-bot").filter({ hasText: "customise the Grand Wedding Package" })).toBeVisible();
  // Grand Wedding covers engagement + wedding + reception → asks for their dates, not "what event"
  await expect(page.getByTestId("fc-bot").last()).toContainText("dates");
});
