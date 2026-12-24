import { test, expect, type Page } from "@playwright/test";

type O = Record<string, unknown>;
const mk = (o: O = {}): O => ({
  reference: "BCP-2026-0148", customerName: "Priya Raman", phone: "9999999999", email: "", eventType: "Baby Shoot", eventDate: "15 Mar 2026", eventDateRaw: "2026-03-15",
  total: 12000, paid: 5000, balance: 7000, status: "NOT_SUBMITTED", stage: "", utr: "", submittedAt: "", claimedAmount: 0, history: [], reviewNote: "", driveUrl: "", hasProof: false, duplicateUtrRefs: [], ledger: [], ...o,
});


/** Detail and editor blocks are collapsible; open every one so a test can reach its fields. */
async function openSections(page: Page) {
  await page.locator('[data-testid^="sec-"]').first().waitFor();
  for (let i = 0; i < 10; i++) {
    const closed = page.locator('[data-testid^="sec-"][aria-expanded="false"]');
    if (!(await closed.count())) break;
    await closed.first().click();
  }
}

async function setup(page: Page, orders: O[]) {
  const calls: O[] = [];
  const list = [...orders];
  const store: { packages: unknown; prices: unknown; team: unknown[]; expenses: O[] } = { packages: null, prices: null, team: [], expenses: [] };
  await page.addInitScript(() => sessionStorage.setItem("bcp-admin-idtoken", "GOOD"));
  await page.route("https://accounts.google.com/**", (r) => r.abort());
  await page.route("https://script.google.com/**", async (route) => {
    const b = JSON.parse(route.request().postData() || "{}");
    calls.push(b);
    const reply = (j: unknown) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(j) });
    if (b.action === "admin.orders") return reply({ ok: true, data: { admin: "owner@example.com", nextRef: "BCP-NOV26-001", guestSheetUrl: "https://docs.google.com/spreadsheets/d/GUESTS/edit#gid=7", stages: ["Booked", "Shoot done", "Copy files", "Culling", "Editing", "Instagram prep", "Album design", "Customer review", "Delivered"], orders: list } });
    if (b.action === "admin.recordCash") {
      const amt = Number(b.amount);
      if (amt > 7000) return reply({ ok: false, error: "amount_too_high", message: "The cash amount cannot be more than the balance due (₹7,000)." });
      return reply({ ok: true, data: { order: mk({ paid: 5000 + amt, balance: 7000 - amt, status: "PARTIALLY_PAID", ledger: [{ at: "2026-11-20T06:30:00.000Z", amount: amt, utr: "CASH", by: "owner@example.com", note: b.note }] }) } });
    }
    if (b.action === "admin.deleteOrder") {
      if (String(b.confirm).toUpperCase() !== String(b.ref).toUpperCase()) return reply({ ok: false, error: "confirm_required", message: "Type the order reference to confirm deletion." });
      const i = list.findIndex((x) => x.reference === b.ref); if (i >= 0) list.splice(i, 1);
      return reply({ ok: true, data: { deleted: b.ref, backupTo: ["owner@example.com"], emailed: true, emailStatus: "", driveUrl: "https://drive.google.com/drive/folders/BACKUP1", files: 1 } });
    }
    if (b.action === "admin.galleryPicks") return reply({ ok: true, data: { picks: [{ id: "IMG0000000001aaaa", name: "IMG_001.jpg", set: "", t: "https://lh3.googleusercontent.com/aaa" }, { id: "IMG0000000003cccc", name: "M_001.jpg", set: "Mehendi", t: "" }], missing: 1, sentAt: "2026-12-21T10:00:00.000Z", total: 120 } });
    if (b.action === "admin.saveChecklist") return reply({ ok: true, data: { ref: b.ref, checklist: (b.checklist || []).map((c: O) => ({ t: c.t, d: !!c.d, at: c.d ? "2026-12-21T10:00:00.000Z" : "" })) } });
    if (b.action === "admin.markNotesSeen") return reply({ ok: true, data: { ref: b.ref } });
    if (b.action === "admin.deletePayment") {
      const o = list.find((x) => x.reference === b.ref) as O | undefined;
      const led = ((o?.ledger as O[]) || []).filter((l) => !(l.at === b.at && l.amount === b.amount && l.utr === b.utr));
      return reply({ ok: true, data: { order: { ...(o || {}), ledger: led, paid: led.reduce((n, l) => n + Number(l.amount), 0) } } });
    }
    if (b.action === "admin.team") return reply({ ok: true, data: { team: store.team } });
    if (b.action === "admin.saveTeam") { store.team = b.team; return reply({ ok: true, data: { team: b.team } }); }
    if (b.action === "admin.saveAllocation") return reply({ ok: true, data: { allocation: b.allocation } });
    if (b.action === "admin.expenses") return reply({ ok: true, data: { expenses: store.expenses } });
    if (b.action === "admin.saveExpense") {
      if (!(Number(b.amount) > 0)) return reply({ ok: false, error: "invalid_amount", message: "Enter the expense amount." });
      const id = b.id || `EX-${store.expenses.length + 1}`;
      store.expenses = [{ id, date: b.date, category: b.category, amount: Number(b.amount), vendor: b.vendor, mode: b.mode, note: b.note, by: "owner" }, ...store.expenses.filter((e) => e.id !== id)];
      return reply({ ok: true, data: { id } });
    }
    if (b.action === "admin.deleteExpense") { store.expenses = store.expenses.filter((e) => e.id !== b.id); return reply({ ok: true, data: { id: b.id } }); }
    if (b.action === "admin.uploadImage") return reply({ ok: true, data: { url: "https://lh3.googleusercontent.com/d/ABCDEFGHIJKLMNOP=w1200" } });
    if (b.action === "admin.catalog") return reply({ ok: true, data: { packages: store.packages, prices: store.prices, packagesUpdatedAt: "", pricesUpdatedAt: "" } });
    if (b.action === "admin.saveCatalog") { store[b.kind as "packages" | "prices"] = b.data; return reply({ ok: true, data: { kind: b.kind, data: b.data, updatedAt: "now" } }); }
    if (b.action === "admin.setStage" && b.stage === "Delivered") return reply({ ok: false, error: "delivery_blocked", message: "Cannot mark as Delivered yet: payment is not cleared." });
    if (b.action === "admin.setStage") return reply({ ok: true, data: { stage: b.stage } });
    if (b.action === "admin.saveOrder") {
      if (String(b.phone).replace(/\D/g, "").length !== 10) return reply({ ok: false, error: "invalid_phone", message: "Enter the 10-digit mobile number." });
      const o = mk({ reference: b.reference || "BCP-2026-0201", customerName: b.customerName, phone: b.phone, eventType: b.eventType, packageName: b.packageName, packageDetails: String(b.packageDetails || "").split("\n").filter(Boolean), packageTotal: Number(b.packageTotal), items: (b.items || []).map((i: O) => ({ name: i.name, qty: Number(i.qty), price: Number(i.price), amount: Number(i.qty) * Number(i.price) })), total: Number(b.packageTotal) + (b.items || []).reduce((n: number, i: O) => n + Number(i.qty) * Number(i.price), 0), paid: Number(b.paid), balance: Number(b.packageTotal) + (b.items || []).reduce((n: number, i: O) => n + Number(i.qty) * Number(i.price), 0) - Number(b.paid), stage: b.stage });
      return reply({ ok: true, data: { order: o } });
    }
    if (b.action === "admin.saveDetails") {
      const extras = (b.items || []).reduce((n: number, i: O) => n + Number(i.qty) * Number(i.price), 0);
      const dsc = b.discount && Number(b.discount.value) > 0 ? (b.discount.type === "percent" ? Math.round(Number(b.packageTotal) * Number(b.discount.value)) / 100 : Number(b.discount.value)) : 0;
      const total = Number(b.packageTotal) - dsc + extras;
      return reply({ ok: true, data: { order: mk({ discount: { label: b.discount?.label || "", type: b.discount?.type, value: Number(b.discount?.value || 0), amount: dsc }, packageName: b.packageName, packageDetails: String(b.packageDetails || "").split("\n").filter(Boolean), packageTotal: Number(b.packageTotal), items: (b.items || []).map((i: O) => ({ name: i.name, qty: Number(i.qty), price: Number(i.price), amount: Number(i.qty) * Number(i.price) })), customerNote: b.customerNote, links: b.links, deliveryPlan: b.deliveryPlan, total, balance: total - 5000, milestones: [{ key: "photos", label: "Photo delivery", pct: 50, due: "", amount: 1, paid: 0, status: "due", delivers: (b.deliveryPlan || {}).photos }] }) } });
    }
    if (b.action === "admin.decide") return reply({ ok: true, data: { order: mk({ status: "PARTIALLY_PAID", paid: 7000, balance: 5000 }) } });
    return reply({ ok: false, error: "unknown_action", message: "Unknown request." });
  });
  return calls;
}

test("admin lists all orders, filters and searches", async ({ page }) => {
  await setup(page, [mk(), mk({ reference: "BCP-2026-0149", customerName: "Arun Kumar", status: "PENDING", claimedAmount: 7000, utr: "12345" })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await expect(page.getByTestId("admin-row")).toHaveCount(2);
  await page.getByRole("button", { name: /^Needs review \d/ }).click();
  await expect(page.getByTestId("admin-row")).toHaveCount(1);
  await page.getByRole("button", { name: /^All/ }).click();
  await page.getByLabel("Search orders").fill("priya");
  await expect(page.getByTestId("admin-row")).toHaveCount(1);
});

test("admin sees sign-in when there is no session", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (r) => r.abort());
  await page.goto("/admin/");
  await expect(page.getByTestId("admin-signin")).toBeVisible();
});

test("admin can set the progress stage", async ({ page }) => {
  const calls = await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await page.getByTestId("admin-stage").selectOption("Album design");
  await expect(page.getByText("Progress updated.")).toBeVisible();
  expect(calls.find((c) => c.action === "admin.setStage")).toMatchObject({ ref: "BCP-2026-0148", stage: "Album design" });
});

test("admin can create an order and validation errors show", async ({ page }) => {
  const calls = await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-new").click();
  await openSections(page);
  await page.getByLabel("Customer name").fill("Test Customer");
  await page.getByLabel("Mobile number").fill("123");
  await page.getByLabel("Event type").fill("Wedding");
  await page.getByLabel("Event date").fill("2026-12-20");
  await page.getByLabel("Package price (₹)").fill("50000");
  await page.getByTestId("admin-save").click();
  await expect(page.getByTestId("admin-form-error")).toContainText("10-digit");
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByTestId("admin-save").click();
  await expect(page.getByTestId("admin-detail")).toContainText("Test Customer");
  expect(calls.filter((c) => c.action === "admin.saveOrder").length).toBe(2);
});

test("admin reviews a pending payment: needs the verified tick, then approves", async ({ page }) => {
  const calls = await setup(page, [mk({ status: "PENDING", claimedAmount: 2000, utr: "12345", hasProof: true })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await expect(page.getByTestId("admin-review")).toBeVisible();
  await page.getByTestId("admin-verified").check();
  await page.getByTestId("admin-approve").click();
  await expect(page.getByTestId("admin-detail")).toContainText("Part paid");
  expect(calls.find((c) => c.action === "admin.decide")).toMatchObject({ decision: "approve", verified: true, verifiedAmount: 2000 });
});

test("admin page is usable on small screens without overflow", async ({ page }) => {
  await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await expect(page.getByTestId("admin-detail")).toBeVisible();
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("Delivered is blocked with the reasons shown", async ({ page }) => {
  await setup(page, [mk({ deliveryBlockers: ["payment is not cleared (₹7,000 balance)", "the customer has not approved the album"] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await expect(page.getByTestId("admin-blockers")).toContainText("the customer has not approved the album");
  await page.getByTestId("admin-stage").selectOption("Delivered");
  await expect(page.getByText("Cannot mark as Delivered yet: payment is not cleared.")).toBeVisible();
});

test("new order shows the auto-generated reference hint", async ({ page }) => {
  await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-new").click();
  await openSections(page);
  await expect(page.getByTestId("admin-ref-hint")).toContainText("BCP-NOV26-001");
  await expect(page.getByLabel("Booking reference")).toHaveAttribute("placeholder", "Auto: BCP-NOV26-001");
});

test("admin adds extra items, sees the total, and gets quotation / invoice / WhatsApp actions", async ({ page }) => {
  const calls = await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-new").click();
  await openSections(page);
  await page.getByLabel("Customer name").fill("Test Customer");
  await page.getByLabel("Mobile number").fill("9876543210");
  await page.getByLabel("Event type").fill("Wedding");
  await page.getByLabel("Event date").fill("2026-12-20");
  await page.getByLabel("Package name (shown to the customer)").fill("Wedding Gold");
  await page.getByLabel("Package details — one inclusion per line").fill("Full day coverage\nCandid album");
  await page.getByLabel("Package price (₹)").fill("50000");
  await page.getByTestId("admin-add-item").click();
  await page.getByLabel("Item name").fill("Extra album sheet");
  await page.getByLabel("Quantity").fill("4");
  await page.getByLabel("Price each").fill("500");
  await expect(page.getByTestId("admin-total-calc")).toContainText("52,000");
  await page.getByTestId("admin-save").click();
  await expect(page.getByTestId("admin-detail")).toContainText("Test Customer");
  await openSections(page);
  const save = calls.filter((c) => c.action === "admin.saveOrder").pop() as O;
  expect(save.packageTotal).toBe("50000");
  expect(save.items).toEqual([{ name: "Extra album sheet", qty: "4", price: "500" }]);
  await expect(page.getByTestId("admin-item-list")).toContainText("Extra album sheet");
  await expect(page.getByTestId("admin-item-list")).toContainText("2,000");
  const wa = await page.getByTestId("admin-wa-invoice").getAttribute("href");
  expect(wa).toContain("https://wa.me/919876543210?text=");
  expect(decodeURIComponent(wa || "")).toContain("Extra album sheet");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("admin-pdf-invoice").click()]);
  expect(dl.suggestedFilename()).toBe("BCP-Invoice-BCP-2026-0201.pdf");
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByTestId("admin-pdf-quotation").click()]);
  expect(dl2.suggestedFilename()).toBe("BCP-Quotation-BCP-2026-0201.pdf");
});

test("admin edits package details, adds an additional item, a customer message and a delivery plan", async ({ page }) => {
  const calls = await setup(page, [mk({ packageName: "Baby Gold", packageDetails: ["2 hr shoot"], packageTotal: 12000 })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await page.getByTestId("admin-add-request").click();
  await openSections(page);
  await expect(page.getByTestId("admin-details-form")).toBeVisible();
  await page.getByLabel("Item name").fill("Extra album sheet");
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Price each").fill("500");
  await page.getByLabel("50% · Photo delivery").fill("30 edited photos");
  await page.getByLabel("Message for the customer (shown on their portal)").fill("Your video will be ready by 12 Dec.");
  await page.getByLabel("Package details — one inclusion per line").fill("2 hr shoot\n30 photos");
  await expect(page.getByTestId("admin-total-calc")).toContainText("13,000");
  await page.getByTestId("admin-details-save").click();
  await expect(page.getByTestId("admin-item-list")).toContainText("Extra album sheet");
  await expect(page.getByTestId("admin-note")).toContainText("12 Dec");
  await expect(page.getByTestId("admin-milestones")).toContainText("Delivers: 30 edited photos");
  const c = calls.filter((x) => x.action === "admin.saveDetails").pop() as O;
  expect(c.ref).toBe("BCP-2026-0148"); expect(c.packageTotal).toBe("12000");
  expect((c.deliveryPlan as O).photos).toBe("30 edited photos");
});

test("admin picks a website package, adds its add-on and a discount, and sees the payment plan", async ({ page }) => {
  const calls = await setup(page, [mk({ packageName: "Old", packageDetails: [], packageTotal: 12000 })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await page.getByTestId("admin-edit-details").click();
  await openSections(page);
  await page.getByTestId("admin-pick").selectOption({ label: "Baby Shoot Package — ₹5,499" });
  await expect(page.getByLabel("Package name (shown to the customer)")).toHaveValue("Baby Shoot Package");
  await expect(page.getByLabel("Package price (₹)")).toHaveValue("5499");
  await expect(page.getByLabel("Package details — one inclusion per line")).toHaveValue(/Candid photography[\s\S]*Personalized calendar/);
  await page.getByTestId("admin-price-pick").selectOption({ label: "A3 Calendar – 3 Sheets — ₹500" });
  await expect(page.getByLabel("Item name")).toHaveValue("A3 Calendar – 3 Sheets");
  await page.getByTestId("admin-discount-offer").click();
  await expect(page.getByTestId("admin-total-calc")).toContainText("274.95");
  await expect(page.getByTestId("admin-total-calc")).toContainText("Website offer");
  // 5499 - 274.95 = 5224.05 net; + 500 calendar = 5724.05
  await expect(page.getByTestId("admin-total-calc")).toContainText("5,724.05");
  await expect(page.getByTestId("admin-split")).toContainText("522.41");
  await page.getByTestId("admin-details-save").click();
  const c = calls.filter((x) => x.action === "admin.saveDetails").pop() as O;
  expect(c.packageTotal).toBe("5499");
  expect(c.discount).toEqual({ label: "Website offer", type: "percent", value: "5" });
  expect(c.items).toEqual([{ name: "A3 Calendar – 3 Sheets", qty: "1", price: "500" }]);
});

test("admin edits the item price list (admin-only) and uses it in an order", async ({ page }) => {
  const calls = await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-tab-prices").click();
  await expect(page.locator('[data-testid="admin-prices"] input[value="Album Bag"]')).toHaveCount(1);
  const bag = page.getByTestId("admin-price-row").filter({ has: page.locator('input[value="Album Bag"]') });
  await bag.getByLabel("Price").fill("550");
  await page.getByTestId("admin-prices-save").click();
  await expect(page.getByTestId("admin-prices-msg")).toContainText("Saved");
  const c = calls.filter((x) => x.action === "admin.saveCatalog").pop() as O;
  expect(c.kind).toBe("prices");
  expect((c.data as O[]).find((i) => i.name === "Album Bag")).toMatchObject({ price: 550 });
  // the order form offers the saved price
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-new").click();
  await openSections(page);
  await page.getByTestId("admin-price-pick").selectOption({ label: "Album Bag — ₹550" });
  await expect(page.getByLabel("Price each")).toHaveValue("550");
});

test("admin adds and edits website packages and saves them to the live site", async ({ page }) => {
  const calls = await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-tab-packages").click();
  await expect(page.getByTestId("admin-pkg-list")).toContainText("Budget Wedding Package");
  await page.getByTestId("admin-pkg-add").click();
  await page.getByLabel("Package name").fill("Engagement Gold");
  await page.getByLabel("Category").fill("Engagement");
  await page.getByLabel(/^Price \(₹\)/).fill("25000");
  await page.getByLabel("Short description").fill("Candid engagement coverage.");
  await page.getByLabel(/^Inclusions/).fill("# Coverage\nCandid photography\nEdited photos");
  await page.getByTestId("admin-pkg-save").click();
  await expect(page.getByTestId("admin-pkg-msg")).toContainText("Saved");
  const c = calls.filter((x) => x.action === "admin.saveCatalog").pop() as O;
  expect(c.kind).toBe("packages");
  const list = c.data as O[];
  expect(list.length).toBe(6);
  expect(list[5]).toMatchObject({ name: "Engagement Gold", category: "Engagement", startingPrice: 25000, groups: [{ title: "Coverage", items: ["Candid photography", "Edited photos"] }] });
  // the new package is offered when building an order
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-new").click();
  await openSections(page);
  await expect(page.getByTestId("admin-pick")).toContainText("Engagement Gold");
});

test("public site shows the packages saved in the admin panel", async ({ page }) => {
  await page.route("https://script.google.com/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: true, data: { packages: [{ id: "live-one", name: "Live Test Package", category: "Wedding", blurb: "From the admin.", events: ["wedding"], photo: "DWiBQFWkn5V", startingPrice: 12345, groups: [{ title: "Includes", items: ["One thing"] }], addOns: [] }] } }) }));
  await page.goto("/build-your-package/");
  const cards = page.getByTestId("package-card");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Live Test Package");
  await expect(cards.first()).toContainText("12,345");
});

test("admin records a cash payment", async ({ page }) => {
  const calls = await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await page.getByTestId("admin-cash-open").click();
  await page.getByLabel("Cash received (₹)").fill("99999");
  await page.getByTestId("admin-cash-save").click();
  await expect(page.getByTestId("admin-cash-error")).toContainText("balance");
  await page.getByLabel("Cash received (₹)").fill("2000");
  await page.getByLabel(/^Note/).fill("Paid at studio");
  await page.getByTestId("admin-cash-save").click();
  await expect(page.getByTestId("admin-cash-done")).toContainText("₹2,000");
  await expect(page.getByTestId("admin-detail")).toContainText("Cash");
  await expect(page.getByTestId("admin-detail")).toContainText("Paid at studio");
  const c = calls.filter((x) => x.action === "admin.recordCash").pop() as O;
  expect(c).toMatchObject({ ref: "BCP-2026-0148", amount: "2000", note: "Paid at studio" });
});

test("delivery plan can be picked from the package details, links and item suggestions work", async ({ page }) => {
  const calls = await setup(page, [mk({ packageName: "Gold", packageDetails: ["Candid photography", "30 edited photos"], packageTotal: 12000 })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await page.getByTestId("admin-edit-details").click();
  await openSections(page);
  await page.getByTestId("plan-pick-photos").selectOption("30 edited photos");
  await expect(page.getByLabel("50% · Photo delivery")).toHaveValue("30 edited photos");
  await page.getByTestId("plan-pick-photos").selectOption("Candid photography");
  await expect(page.getByLabel("50% · Photo delivery")).toHaveValue("30 edited photos, Candid photography");
  // item name suggestions come from the price list and fill the price
  await page.getByTestId("admin-add-item").click();
  await page.getByLabel("Item name").fill("album b");
  await expect(page.getByTestId("item-suggestions")).toContainText("Album Bag");
  await page.getByTestId("item-suggestions").getByRole("button", { name: /Album Bag/ }).click();
  await expect(page.getByLabel("Item name")).toHaveValue("Album Bag");
  await expect(page.getByLabel("Price each")).toHaveValue("500");
  // optional links
  await page.getByTestId("admin-link-add").selectOption("Video");
  await page.getByTestId("admin-link-add").selectOption("Album review");
  await page.getByLabel("Link address").first().fill("https://youtu.be/abc");
  await page.getByLabel("Link address").nth(1).fill("https://example.com/album");
  await page.getByTestId("admin-details-save").click();
  const c = calls.filter((x) => x.action === "admin.saveDetails").pop() as O;
  expect(c.links).toEqual([{ label: "Video", url: "https://youtu.be/abc" }, { label: "Album review", url: "https://example.com/album" }]);
  expect((c.deliveryPlan as O).photos).toBe("30 edited photos, Candid photography");
});

test("admin uploads a picture for a package and it is saved with the package", async ({ page }) => {
  const calls = await setup(page, [mk()]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-tab-packages").click();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.getByTestId("admin-pkg-file").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: png });
  await expect(page.getByTestId("admin-pkg-preview")).toHaveAttribute("src", /lh3\.googleusercontent\.com/);
  await page.getByTestId("admin-pkg-save").click();
  await expect(page.getByTestId("admin-pkg-msg")).toContainText("Saved");
  const up = calls.find((x) => x.action === "admin.uploadImage") as O;
  expect(up.mime).toBe("image/jpeg"); expect(String(up.data).length).toBeGreaterThan(100);
  const c = calls.filter((x) => x.action === "admin.saveCatalog").pop() as O;
  expect((c.data as O[])[0].image).toBe("https://lh3.googleusercontent.com/d/ABCDEFGHIJKLMNOP=w1200");
});

test("public package card shows an uploaded picture", async ({ page }) => {
  await page.route("https://script.google.com/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: true, data: { packages: [{ id: "x", name: "Pic Package", category: "Wedding", blurb: "b", events: ["wedding"], photo: "DWiBQFWkn5V", image: "https://lh3.googleusercontent.com/d/ABCDEFGHIJKLMNOP=w1200", startingPrice: 1000, groups: [], addOns: [] }] } }) }));
  await page.goto("/build-your-package/");
  await expect(page.getByTestId("package-image")).toHaveAttribute("src", /ABCDEFGHIJKLMNOP/);
});


test("Shoots is the first tab and lists shoot day, customer and team allocation", async ({ page }) => {
  const soon = new Date(Date.now() + 3 * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const calls = await setup(page, [
    mk({ eventDateRaw: soon, stage: "Booked", allocation: { shoot: ["Ravi"], shootTime: "7 am", venue: "Hall", design: "Divya", video: "", shootStatus: "Not started", designStatus: "In progress", videoStatus: "Not started", note: "" } }),
    mk({ reference: "BCP-2026-0100", customerName: "Old Cust", eventDateRaw: "2025-01-05" }),
  ]);
  await page.goto("/admin/");
  await expect(page.getByTestId("admin-tab-shoots")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab").first()).toHaveText("Shoots");
  await expect(page.getByTestId("shoot-card")).toHaveCount(1);
  await expect(page.getByTestId("shoot-card")).toContainText("Priya Raman");
  await expect(page.getByTestId("shoot-card")).toContainText("In 3 days");
  await expect(page.getByTestId("shoot-team-summary")).toContainText("Ravi");
  await page.getByTestId("shoots-view-past").click();
  await expect(page.getByTestId("shoot-card")).toContainText("Old Cust");
  await page.getByTestId("shoots-view-upcoming").click();
  // add team, allocate
  await page.getByTestId("team-toggle").click();
  await page.getByLabel("Name", { exact: true }).fill("Divya");
  await page.getByTestId("team-add").click();
  await expect(page.getByTestId("team-done")).toBeVisible();
  expect(calls.find((c) => c.action === "admin.saveTeam")).toMatchObject({ team: [{ name: "Divya", role: "Photographer" }] });
  await page.getByTestId("shoot-edit").click();
  await page.getByTestId("shoot-pick-Divya").click();
  await page.getByLabel("Video editing allocated to").selectOption("Divya");
  await page.getByLabel("Video editing status").selectOption("In progress");
  await page.getByTestId("alloc-save").click();
  await expect(page.getByTestId("alloc-done")).toBeVisible();
  expect(calls.find((c) => c.action === "admin.saveAllocation")).toMatchObject({ ref: "BCP-2026-0148", allocation: { shoot: ["Ravi", "Divya"].slice(1).length ? expect.arrayContaining(["Divya"]) : [], video: "Divya", videoStatus: "In progress" } });
});

test("Income & expenses tab totals the month, adds, edits and deletes expenses", async ({ page }) => {
  const now = new Date().toISOString();
  const calls = await setup(page, [mk({ ledger: [{ at: now, amount: 5000, utr: "123", by: "o", mode: "UPI", pct: 41.7 }, { at: now, amount: 1000, utr: "CASH", by: "o", note: "hand", mode: "Cash", pct: 8.3 }] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-finance").click();
  await expect(page.getByTestId("fin-income")).toHaveText("₹6,000");
  await expect(page.getByTestId("income-row")).toHaveCount(2);
  await page.getByLabel("Amount ₹").fill("1250");
  await page.getByLabel("Category").selectOption("Travel");
  await page.getByLabel("Paid to (optional)").fill("Cab");
  await page.getByTestId("expense-save").click();
  await expect(page.getByTestId("expense-done")).toBeVisible();
  await expect(page.getByTestId("expense-row")).toHaveCount(1);
  await expect(page.getByTestId("fin-expenses")).toHaveText("₹1,250");
  await expect(page.getByTestId("fin-profit")).toHaveText("₹4,750");
  expect(calls.find((c) => c.action === "admin.saveExpense")).toMatchObject({ category: "Travel", vendor: "Cab", amount: "1250" });
  await page.getByTestId("expense-row").getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Amount ₹").fill("1500");
  await page.getByTestId("expense-save").click();
  await expect(page.getByTestId("fin-expenses")).toHaveText("₹1,500");
  await page.getByTestId("expense-delete").click();
  await page.getByTestId("expense-confirm").click();
  await expect(page.getByTestId("expense-row")).toHaveCount(0);
  await expect(page.getByTestId("fin-profit")).toHaveText("₹6,000");
});

test("Shoots: stage Editing counts in 'In editing' and each shoot has a Google Calendar link", async ({ page }) => {
  const soon = new Date(Date.now() + 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  await setup(page, [
    mk({ eventDateRaw: soon, stage: "Editing", allocation: { shoot: [], shootTime: "7:30 am", venue: "Hall", design: "", video: "", shootStatus: "Not started", designStatus: "Not started", videoStatus: "Not started", note: "" } }),
    mk({ reference: "BCP-2026-0150", customerName: "Second", eventDateRaw: soon, stage: "Booked" }),
  ]);
  await page.goto("/admin/");
  await expect(page.getByTestId("shoots-summary")).toContainText("In editing");
  await expect(page.getByTestId("shoots-summary").locator("p.font-display").nth(2)).toHaveText("1");
  await expect(page.getByTestId("shoots-summary").locator("p.font-display").nth(1)).toHaveText("2");
  const cal = page.getByTestId("shoot-calendar").first();
  const href = await cal.getAttribute("href");
  expect(href).toContain("calendar.google.com/calendar/render");
  expect(href).toContain("action=TEMPLATE");
  expect(href).toContain(`dates=${soon.replace(/-/g, "")}T073000`);
  await expect(page.getByTestId("shoots-ics")).toBeVisible();
});

test("admin deletes an order after typing its reference; backup is emailed", async ({ page }) => {
  const calls = await setup(page, [mk(), mk({ reference: "BCP-2026-0149", customerName: "Arun Kumar" })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  await page.getByTestId("admin-delete").click();
  await expect(page.getByTestId("admin-delete-go")).toBeDisabled();
  await page.getByTestId("admin-delete-confirm").fill("BCP-2026-0149");
  await expect(page.getByTestId("admin-delete-go")).toBeDisabled();
  await page.getByTestId("admin-delete-confirm").fill("bcp-2026-0148");
  await page.getByTestId("admin-delete-go").click();
  await expect(page.getByTestId("admin-notice")).toContainText("BCP-2026-0148 deleted");
  await expect(page.getByTestId("admin-notice")).toContainText("owner@example.com");
  await expect(page.getByTestId("admin-row")).toHaveCount(1);
  expect(calls.some((c) => c.action === "admin.deleteOrder" && c.ref === "BCP-2026-0148")).toBe(true);
});

test("admin sets custom payment stages (must total 100%); unlock options and split follow", async ({ page }) => {
  const calls = await setup(page, [mk({ packageName: "Baby Gold", packageDetails: ["2 hr shoot"], packageTotal: 10000, total: 10000 })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await page.getByTestId("admin-edit-details").click();
  await openSections(page);
  await expect(page.getByTestId("admin-payplan-mode")).toHaveValue("standard");
  await expect(page.getByTestId("admin-split")).toContainText("1,000");
  await page.getByTestId("admin-payplan-mode").selectOption("custom");
  await page.getByTestId("admin-payplan-0").fill("20");
  await page.getByTestId("admin-payplan-1").fill("30");
  await page.getByTestId("admin-payplan-2").fill("40");
  await page.getByTestId("admin-payplan-3").fill("20");
  await expect(page.getByTestId("admin-payplan-total")).toContainText("must be exactly 100%");
  await page.getByTestId("admin-payplan-3").fill("10");
  await expect(page.getByTestId("admin-payplan-total")).toContainText("Total 100%");
  await expect(page.getByTestId("admin-split")).toContainText("2,000");
  await expect(page.getByTestId("admin-split")).toContainText("4,000");
  await expect(page.getByLabel("20% · Booking advance")).toBeVisible();
  await expect(page.locator("#ln-unlock-0, [data-testid=admin-links] select").first()).toBeAttached();
  await page.getByTestId("admin-details-save").click();
  const c = calls.filter((x) => x.action === "admin.saveDetails").pop() as O;
  expect(c.payPlan).toEqual(["20", "30", "40", "10"]);
});

test("admin sees new customer comments on the list, the Orders tab and the order, and can mark them read", async ({ page }) => {
  const calls = await setup(page, [mk({ customerNotes: [{ at: "2026-11-30T14:04:00.000Z", kind: "changes", text: "Please swap page 3 photo" }], unreadNotes: 1 }), mk({ reference: "BCP-2026-0149", customerName: "Arun Kumar" })]);
  await page.goto("/admin/");
  await expect(page.getByTestId("admin-unread-total")).toHaveText("1");
  await page.getByTestId("admin-tab-orders").click();
  await expect(page.getByTestId("admin-row-comment")).toHaveCount(1);
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  await expect(page.getByTestId("admin-comments")).toContainText("Please swap page 3 photo");
  await expect(page.getByTestId("admin-comments")).toContainText("Asked for changes");
  await page.getByTestId("admin-comments-read").click();
  await expect(page.getByTestId("admin-row-comment")).toHaveCount(0);
  await expect(page.getByTestId("admin-unread-total")).toHaveCount(0);
  await expect(page.getByTestId("admin-comments")).toContainText("Please swap page 3 photo");
  expect(calls.some((c) => c.action === "admin.markNotesSeen" && c.ref === "BCP-2026-0148")).toBe(true);
});

test("admin deletes an income payment after confirming; income and the order's ledger update", async ({ page }) => {
  const now = new Date().toISOString();
  const calls = await setup(page, [mk({ ledger: [{ at: now, amount: 5000, utr: "123", by: "o", mode: "UPI", pct: 41.7 }, { at: now, amount: 1000, utr: "CASH", by: "o", mode: "Cash", pct: 8.3 }] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-finance").click();
  await expect(page.getByTestId("fin-income")).toHaveText("₹6,000");
  await page.getByTestId("income-delete").nth(1).click();
  await expect(page.getByTestId("income-delete-box")).toContainText("paid amount goes down");
  await page.getByTestId("income-delete-box").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("income-delete-box")).toHaveCount(0);
  expect(calls.some((c) => c.action === "admin.deletePayment")).toBe(false);
  await page.getByTestId("income-delete").first().click();
  await page.getByTestId("income-delete-go").click();
  await expect(page.getByTestId("income-row")).toHaveCount(1);
  await expect(page.getByTestId("fin-income")).toHaveText("₹1,000");
  expect(calls.find((c) => c.action === "admin.deletePayment")).toMatchObject({ ref: "BCP-2026-0148", amount: expect.any(Number), utr: expect.any(String) });
});

test("admin sends delivery guides on WhatsApp: how to open it when paid enough, a reminder with the shortfall when not", async ({ page }) => {
  const ms = [1200, 6000, 3600, 1200].map((amount, i) => ({ key: `m${i}`, label: `Stage ${i + 1}`, pct: [10, 50, 30, 10][i], due: "", amount, paid: 0, status: "due" }));
  await setup(page, [mk({ milestones: ms, driveUrl: "https://drive.google.com/drive/folders/PHOTOS1", driveUnlock: 2, links: [{ label: "Album review", url: "https://example.com/album", unlock: 1 }, { label: "Reel", url: "https://example.com/reel", unlock: 4 }] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  await openSections(page);
  await expect(page.getByTestId("admin-delivery-row")).toHaveCount(3);
  const hrefs = await page.getByTestId("admin-wa-delivery").evaluateAll((els) => els.map((e) => decodeURIComponent((e as HTMLAnchorElement).href)));
  // Photos (needs 60% = ₹7,200, paid ₹5,000): reminder only, no link leaked
  expect(hrefs[0]).toContain("wa.me/919999999999");
  expect(hrefs[0]).toContain("opens in your portal once 60%");
  expect(hrefs[0]).toContain("Rs. 2,200 more");
  expect(hrefs[0]).not.toContain("PHOTOS1");
  // Album review (needs 10% = ₹1,200): the link itself
  expect(hrefs[1]).not.toContain("example.com/album"); // the raw link is never pasted
  expect(hrefs[1]).toContain("is ready");
  expect(hrefs[1]).toContain("How to open it");
  expect(hrefs[1]).toContain("/account/?ref=BCP-2026-0148");
  expect(hrefs[1]).toContain('Album review* under "Your links"');
  // Reel (needs 100%): reminder
  expect(hrefs[2]).toContain("opens in your portal once 100%");
  expect(hrefs[2]).not.toContain("example.com/reel");
  for (const h of hrefs) expect(h).not.toMatch(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\uFE0F\u20E3\u2500-\u257F]/u);
  await expect(page.getByTestId("admin-wa-delivery").nth(1)).toHaveText("Send guide");
  await expect(page.getByTestId("admin-wa-delivery").first()).toHaveText("Send reminder");
  // photos are still locked here, so no selection button yet
  await expect(page.getByTestId("admin-wa-selection")).toHaveCount(0);
});

test("photo release dropdown offers 'Link view without payment' and a 0-level order shows as unlocked", async ({ page }) => {
  await setup(page, [mk({ paid: 0, driveUrl: "https://drive.google.com/drive/folders/PHOTOS1", driveUnlock: 0 })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  await expect(page.getByTestId("admin-delivery-row").first()).toContainText("Unlocked");
  await page.getByTestId("admin-edit").click();
  await page.getByTestId("sec-gallery").last().click();
  await expect(page.getByTestId("admin-drive-unlock")).toHaveValue("0");
  await expect(page.getByTestId("admin-drive-unlock").locator("option").first()).toHaveText(/Link view without payment/);
});

test("the admin home links to the Guests Google Sheet", async ({ page }) => {
  await setup(page, [mk({})]);
  await page.goto("/admin/");
  await expect(page.getByTestId("admin-guest-sheet")).toHaveAttribute("href", "https://docs.google.com/spreadsheets/d/GUESTS/edit#gid=7");
});

test("one common button sends the booking details to the customer's own WhatsApp number (plain text)", async ({ page }) => {
  await setup(page, [mk({ driveUrl: "https://drive.google.com/drive/folders/ABC", packageName: "Birthday Shoot", packageDetails: ["Complete Photoshoot", "10 Selected Edited Photo"] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  const href = decodeURIComponent((await page.getByTestId("admin-share-details").getAttribute("href")) || "");
  expect(href.startsWith("https://wa.me/919999999999?text=")).toBe(true); // goes to the customer's number
  expect(href).toContain("here are your booking details");
  expect(href).toContain("Booking reference: BCP-2026-0148");
  expect(href).toContain("- Complete Photoshoot");
  expect(href).toContain("Balance:");
  expect(href).toContain("Your photo gallery");
  expect(href).toContain("/account/?ref=BCP-2026-0148&gallery=1");
  expect(href).not.toContain("drive.google.com");
  expect(href).toContain("/account/?ref=BCP-2026-0148");
  expect(href).not.toMatch(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/u);
});

test("unlocked photos get a 'Send selection link' WhatsApp button that deep-links to the gallery", async ({ page }) => {
  await setup(page, [mk({ paid: 12000, driveUrl: "https://drive.google.com/drive/folders/PHOTOS1", driveUnlock: 1 })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  const href = decodeURIComponent((await page.getByTestId("admin-wa-selection").getAttribute("href")) || "");
  expect(href).toContain("wa.me/91");
  expect(href).toContain("photo selection");
  expect(href).toContain("&gallery=1");
  expect(href).not.toContain("PHOTOS1");
  // plain text only: WhatsApp for Windows shows emoji from wa.me links as "�"
  expect(href).not.toMatch(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\uFE0F\u20E3\u2500-\u257F]/u);
  expect(href).toContain("1. Tap this link");
});

test("bell on the admin home counts customer requests and payments to review, opens the order and clears comments", async ({ page }) => {
  await setup(page, [
    mk({ reference: "BCP-A", customerName: "Anita", status: "PENDING", claimedAmount: 3000, utr: "12345", submittedAt: "2026-11-20T06:30:00.000Z" }),
    mk({ reference: "BCP-B", customerName: "Bala", unreadNotes: 2, customerNotes: [{ at: "2026-11-18T06:30:00.000Z", kind: "approve", text: "" }, { at: "2026-11-21T06:30:00.000Z", kind: "selection", text: "Selected 12 photos" }] }),
    mk({ reference: "BCP-C", customerName: "Chitra" }),
  ]);
  await page.goto("/admin/");
  await expect(page.getByTestId("admin-bell-count")).toHaveText("3");
  await page.getByTestId("admin-bell").click();
  const items = page.getByTestId("admin-bell-item");
  await expect(items).toHaveCount(3);
  await expect(items.first()).toContainText("Bala");
  await expect(items.first()).toContainText("album selection");
  await expect(page.getByTestId("admin-bell-panel")).toContainText("Payment to review");
  await items.nth(2).click();
  await expect(page.getByTestId("admin-detail")).toContainText("Bala");
  await page.getByTestId("admin-bell").click();
  await page.getByTestId("admin-bell-read").click();
  await expect(page.getByTestId("admin-bell-count")).toHaveText("1");
});

test("order detail leads with the numbers and what needs attention; sections collapse", async ({ page }) => {
  await setup(page, [mk({ status: "PENDING", claimedAmount: 3000, utr: "12345", unreadNotes: 1, customerNotes: [{ at: "2026-11-20T06:30:00.000Z", kind: "changes", text: "Please change page 3" }] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").click();
  const sum = page.getByTestId("admin-summary");
  await expect(sum).toContainText("12,000"); await expect(sum).toContainText("5,000"); await expect(sum).toContainText("7,000");
  // payment review and comments come before the collapsible sections
  const rv = await page.getByTestId("admin-review").boundingBox(); const cm = await page.getByTestId("admin-comments").boundingBox(); const pay = await page.getByTestId("sec-payments").boundingBox();
  expect(rv!.y).toBeLessThan(pay!.y); expect(cm!.y).toBeLessThan(pay!.y);
  await expect(page.getByTestId("sec-docs")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("admin-pdf-invoice")).toBeHidden();
  await page.getByTestId("sec-docs").click();
  await expect(page.getByTestId("admin-pdf-invoice")).toBeVisible();
  // the editor is split into the same kind of sections, the first one open
  await page.getByTestId("admin-edit").click();
  await expect(page.getByTestId("sec-customer")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("sec-stages")).toHaveAttribute("aria-expanded", "false");
});

test("admin sees what the customer selected in the in-site gallery and can copy the file names; a single-file link explains itself", async ({ page }) => {
  await page.route("https://lh3.googleusercontent.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  const calls = await setup(page, [mk({ driveUrl: "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv", selectionCount: 3, selectionSentAt: "2026-12-21T10:00:00.000Z" }), mk({ reference: "BCP-2026-0150", customerName: "Single File", driveUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view" }), mk({ reference: "BCP-2026-0151", customerName: "No Drive" })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  await expect(page.getByTestId("admin-gallery-count")).toContainText("3 in album selection");
  await page.getByTestId("admin-gallery-load").click();
  await expect(page.getByTestId("admin-gallery-picks")).toContainText("2 of 120 photos selected");
  await expect(page.getByTestId("admin-gallery-picks")).toContainText("1 no longer in the folder");
  await expect(page.getByTestId("admin-gallery-picks")).toContainText("Mehendi / M_001.jpg");
  expect(calls.some((c) => c.action === "admin.galleryPicks" && c.ref === "BCP-2026-0148")).toBe(true);
  await page.getByTestId("admin-row").nth(1).click();
  await openSections(page);
  await expect(page.getByTestId("admin-gallery-file")).toContainText("single-file");
  await page.getByTestId("admin-row").nth(2).click();
  await openSections(page);
  await expect(page.getByTestId("admin-gallery-none")).toContainText("folder");
});

test("global search on the admin home finds customers by name, mobile and reference, and opens pages", async ({ page }) => {
  await setup(page, [
    mk({ reference: "BCP-A", customerName: "Anita Rao", phone: "9876543210", eventType: "Wedding" }),
    mk({ reference: "BCP-B", customerName: "Bala Kumar", phone: "9000011111", eventType: "Baby shoot" }),
  ]);
  await page.goto("/admin/");
  const input = page.getByTestId("admin-search-input");
  await input.fill("anita");
  await expect(page.getByTestId("admin-search-hit")).toHaveCount(1);
  await input.fill("90000 111");
  await expect(page.getByTestId("admin-search-hit").first()).toContainText("Bala Kumar");
  await page.getByTestId("admin-search-hit").first().click();
  await expect(page.getByTestId("admin-detail")).toContainText("Bala Kumar");
  await input.fill("income");
  await page.getByTestId("admin-search-hit").first().click();
  await expect(page.getByTestId("admin-tab-finance")).toHaveAttribute("aria-selected", "true");
  await input.fill("zzzz");
  await expect(page.getByTestId("admin-search-none")).toBeVisible();
});

test("the same Drive link in 'Other links' is flagged and not shown twice", async ({ page }) => {
  await setup(page, [mk({ driveUrl: "https://drive.google.com/drive/folders/ABC", links: [{ label: "Photos", url: "https://drive.google.com/drive/folders/ABC", unlock: 2 }] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  await expect(page.getByTestId("admin-delivery-row")).toHaveCount(1);
  // editing: the repeated Drive link is dropped from "Other links" automatically; the folder field stays the one photo link
  await page.getByTestId("admin-edit-details").click();
  await expect(page.getByTestId("admin-link-row")).toHaveCount(0);
  await expect(page.getByTestId("admin-link-dup")).toHaveCount(0);
});

test("old default checklist steps are replaced by the package lines (ticks kept)", async ({ page }) => {
  await setup(page, [mk({ packageDetails: ["Complete Photoshoot", "10 Selected Edited Photo"], checklist: [{ t: "Booking confirmed", d: true, at: "" }, { t: "Album delivered", d: false, at: "" }, { t: "Complete Photoshoot", d: true, at: "" }] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  await expect(page.getByTestId("admin-check")).toHaveCount(2);
  await expect(page.getByTestId("admin-checklist")).not.toContainText("Album delivered");
  await expect(page.getByTestId("admin-check").first()).toBeChecked();
  await expect(page.getByTestId("admin-check").nth(1)).not.toBeChecked();
});

test("admin ticks the delivery checklist (saved straight away), fills it from the package, and downloads the album selection as Word", async ({ page }) => {
  await setup(page, [mk({ driveUrl: "https://drive.google.com/drive/folders/ABC", packageDetails: ["30 edited photos"], guests: [{ name: "Ravi", phone: "9876500000", at: "2026-12-21T10:00:00.000Z", visits: 2 }] })]);
  await page.goto("/admin/");
  await page.getByTestId("admin-tab-orders").click();
  await page.getByTestId("admin-row").first().click();
  await openSections(page);
  // the checklist is exactly the package lines, with no default steps
  await expect(page.getByTestId("admin-check")).toHaveCount(1);
  await expect(page.getByTestId("admin-checklist")).toContainText("30 edited photos");
  await expect(page.getByTestId("admin-checklist")).not.toContainText("Booking confirmed");
  await page.getByTestId("admin-check").first().click();
  await expect(page.getByTestId("admin-check").first()).toBeChecked();
  await page.getByTestId("admin-check-text").fill("Teaser delivered");
  await page.getByTestId("admin-check-add").click();
  await expect(page.getByTestId("admin-checklist")).toContainText("Teaser delivered");
  await expect(page.getByTestId("admin-guests")).toContainText("Ravi");
  await page.getByTestId("admin-gallery-load").click();
  const [doc] = await Promise.all([page.waitForEvent("download"), page.getByTestId("admin-gallery-doc").click()]);
  expect(doc.suggestedFilename()).toMatch(/album-selection\.docx$/);
});
