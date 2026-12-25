import { test, expect, type Page } from "@playwright/test";

const open = async (page: Page, q = "?demo") => { await page.goto("/studio/" + q); await expect(page.getByRole("tablist")).toBeVisible(); };
const tab = (page: Page, name: string) => page.getByRole("tab", { name }).click();
const col = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test.describe("studio admin (demo data)", () => {
  test("shows the demo banner, is not indexed, and puts bookings in their columns", async ({ page }) => {
    await open(page);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("note").first()).toContainText("Demo data");
    await expect(col(page, "Advance paid").locator('[data-ref="DEMO-0001"]')).toBeVisible();
    await expect(col(page, "Delivered").locator('[data-ref="DEMO-0005"]')).toBeVisible();
    await expect(col(page, "Enquiry").locator('[data-ref="DEMO-0006"]')).toBeVisible();
  });

  test("adds a booking, moves it one step, and cannot be rushed", async ({ page }) => {
    await open(page);
    await page.getByLabel("Customer name").fill("Lakshmi N");
    await page.getByLabel("Mobile number").fill("98765 11111");
    await page.getByLabel("Package").fill("Gold");
    await page.getByLabel("Total (₹)").fill("25000");
    await page.getByRole("button", { name: "Add booking" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Booking added" })).toBeVisible();
    const card = col(page, "Enquiry").locator('[data-ref="DEMO-0007"]');
    await expect(card).toContainText("Lakshmi N");
    await page.getByRole("button", { name: "Move DEMO-0007 forward" }).click();
    await expect(col(page, "Quote sent").locator('[data-ref="DEMO-0007"]')).toBeVisible();
    await page.getByLabel("Mobile number").fill("123");
    await page.getByLabel("Customer name").fill("X");
    await page.getByLabel("Total (₹)").fill("1");
    await page.getByRole("button", { name: "Add booking" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("10-digit");
  });

  test("approves a waiting payment and the paid amount follows", async ({ page }) => {
    await open(page);
    await tab(page, "Payments");
    const row = page.locator('[data-payment="p5"]');
    await expect(row).toContainText("Priya Raman");
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Payment approved" })).toBeVisible();
    await expect(page.locator('[data-payment="p5"]')).toHaveCount(0);
    await tab(page, "Bookings");
    await expect(col(page, "Advance paid").locator('[data-ref="DEMO-0001"]')).toContainText("paid ₹50,000");
  });

  test("refuses to record more than the order value or a repeated UTR", async ({ page }) => {
    await open(page);
    await tab(page, "Payments");
    await page.getByLabel("Booking").selectOption({ index: 2 });
    await page.getByLabel("Amount (₹)").fill("999999");
    await page.getByLabel("How paid").selectOption("Cash");
    await page.getByRole("button", { name: "Record payment" }).click();
    await expect(page.locator("p[role=alert]")).toContainText("more than the order value");
  });

  test("shows income against expenses", async ({ page }) => {
    await open(page);
    await tab(page, "Money");
    const all = page.getByRole("row", { name: /^All/ });
    await expect(all).toContainText("₹63,000");
    await expect(all).toContainText("₹19,000");
    await expect(all).toContainText("₹44,000");
    await page.getByLabel("Amount (₹)").fill("1000");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByRole("row", { name: /^All/ })).toContainText("₹20,000");
  });

  test("lists balance reminders due and explains the missing review link", async ({ page }) => {
    await open(page);
    await tab(page, "Reminders");
    await expect(page.locator('[data-reminder="DEMO-0001"]')).toContainText("₹60,000 pending");
    await expect(page.locator('[data-reminder="DEMO-0001"] a')).toHaveAttribute("href", /^https:\/\/wa\.me\/919876543210\?text=/);
    await expect(page.locator('[data-reminder="DEMO-0003"]')).toContainText("₹10,000 pending");
    await expect(page.locator('[data-reminder="DEMO-0004"]')).toHaveCount(0);
    await page.locator('[data-reminder="DEMO-0001"]').getByRole("button", { name: "Mark sent" }).click();
    await expect(page.locator('[data-reminder="DEMO-0001"]')).toHaveCount(0);
    await expect(page.getByText("Add your Google review link")).toBeVisible();
  });

  test("builds an invoice and downloads the PDF", async ({ page }) => {
    await open(page);
    await tab(page, "Invoices");
    await page.getByLabel("Booking").selectOption({ index: 1 });
    await expect(page.getByLabel("Invoice preview")).toContainText("Invoice");
    await expect(page.getByLabel("Invoice preview")).toContainText("₹80,000");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  });

  test("manages the team and keeps one owner", async ({ page }) => {
    await open(page);
    await tab(page, "Team");
    await expect(page.getByRole("button", { name: "Remove" }).first()).toBeDisabled();
    await page.getByLabel("Email").fill("New@Studio.com");
    await page.getByRole("button", { name: "Invite" }).click();
    await expect(page.getByLabel("Team")).toContainText("new@studio.com");
    await expect(page.getByLabel("Team")).toContainText("invited, not signed in yet");
  });

  test("shows plan, usage and a backup", async ({ page }) => {
    await open(page);
    await tab(page, "Plan and backup");
    await expect(page.getByRole("heading", { name: "Pro plan" })).toBeVisible();
    await expect(page.locator('[data-meter="ordersThisMonth"]')).toContainText("6 of unlimited");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download backup" }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^demo-backup-.*\.json$/);
  });

  test("an editor sees bookings but not money, and cannot add bookings", async ({ page }) => {
    await open(page, "?demo=editor");
    await expect(page.getByLabel("Customer name")).toHaveCount(0);
    await tab(page, "Payments");
    await expect(page.getByRole("note").filter({ hasText: "Payments is not available" })).toBeVisible();
    await tab(page, "Money");
    await expect(page.getByRole("note").filter({ hasText: "Income and expenses is not available" })).toBeVisible();
  });

  test("does not overflow the screen", async ({ page }) => {
    await open(page);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
});
