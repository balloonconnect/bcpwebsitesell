import { test, expect, type Page } from "@playwright/test";
import { deriveProgress, parseEventDate } from "../src/lib/account/progress";
import type { Order } from "../src/lib/account/api";

const order = (o: Partial<Order> = {}): Order => ({
  reference: "BCP-2026-0148", customerName: "Priya Raman", eventType: "Baby Shoot", eventDate: "15 Mar 2026",
  total: 12000, paid: 5000, balance: 7000, status: "NOT_SUBMITTED", utr: "", submittedAt: "", claimedAmount: 0,
  history: [{ kind: "earlier", at: "", amount: 5000, utr: "" }], reviewNote: "", driveUrl: "", ...o,
});

async function mockApi(page: Page, o: Order, onCall?: (b: { action: string; ref?: string; phone?: string }) => void) {
  await page.route("https://script.google.com/**", async (route) => {
    const body = JSON.parse(route.request().postData() || "{}");
    onCall?.(body);
    const reply = (j: unknown) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(j) });
    if (body.action === "lookup") {
      if (!(body.phone === "9999999999" || (!body.phone && String(body.ref).toUpperCase() === "BCP-2026-0148"))) return reply({ ok: false, error: "not_found", message: "We couldn't find that booking. Check the reference and phone number." });
      return reply({ ok: true, data: { token: "tok", order: o } });
    }
    return reply({ ok: true, data: { order: o } });
  });
}

const login = async (page: Page, phone = "9999999999") => {
  await page.goto("/account/");
  await page.getByLabel("Booking reference").fill("bcp-2026-0148");
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByTestId("acct-submit").click();
};

test("progress follows the nine studio stages", () => {
  expect(parseEventDate("15 Mar 2026")?.getMonth()).toBe(2);
  expect(parseEventDate("sometime soon")).toBeNull();
  expect(parseEventDate("25/10/2026")?.getMonth()).toBe(9);
  expect(parseEventDate("2026-10-26")?.getDate()).toBe(26);
  const blank = deriveProgress(order({ stage: "" }));
  expect(blank.map((x) => x.title)).toEqual(["Booked", "Shoot done", "Copy files", "Culling", "Editing", "Instagram prep", "Album design", "Customer review", "Delivered"]);
  expect(blank[0].state).toBe("current");
  const mid = deriveProgress(order({ stage: "Editing" }));
  expect(mid.map((x) => x.state)).toEqual(["done", "done", "done", "done", "current", "upcoming", "upcoming", "upcoming", "upcoming"]);
  expect(deriveProgress(order({ stage: "Delivered" })).every((x) => x.state === "done")).toBe(true);
});

test("login rejects bad input and shows backend errors", async ({ page }) => {
  await mockApi(page, order());
  await page.goto("/account/");
  await page.getByTestId("acct-submit").click();
  await expect(page.getByText("Enter your booking reference or mobile number.")).toBeVisible();
  await login(page, "8888888888");
  await expect(page.getByTestId("acct-form-error")).toContainText("couldn't find");
});

test("customer sees status, progress and payment QR; session persists; sign out works", async ({ page }) => {
  const calls: string[] = [];
  await mockApi(page, order(), (b) => calls.push(b.action));
  await login(page);
  await expect(page.getByTestId("acct-order")).toBeVisible();
  await expect(page.getByTestId("acct-ref")).toHaveText("BCP-2026-0148");
  await expect(page.getByTestId("acct-status")).toHaveText("Payment due");
  await expect(page.getByTestId("acct-balance")).toHaveText("₹7,000");
  await expect(page.getByTestId("acct-steps").locator("li")).toHaveCount(9);
  await expect(page.getByTestId("acct-pay")).toBeVisible();
  await expect(page.getByTestId("acct-qr")).toBeVisible();
  await expect(page.getByTestId("acct-upi")).toHaveText("7094295334@okbizaxis");
  await expect(page.getByTestId("acct-proof-form")).toBeVisible();
  expect(await page.getByTestId("acct-paid").getAttribute("href")).toContain("BCP-2026-0148");
  expect(calls[0]).toBe("lookup");
  await page.reload();
  await expect(page.getByTestId("acct-order")).toBeVisible();
  expect(calls).toContain("status");
  await page.getByTestId("acct-logout").click();
  await expect(page.getByTestId("acct-login")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("acct-login")).toBeVisible();
});

test("approved order shows photos and hides payment", async ({ page }) => {
  await mockApi(page, order({ status: "APPROVED", paid: 12000, balance: 0, photosUnlocked: true, driveUrl: "https://drive.google.com/drive/folders/abc" }));
  await login(page);
  await expect(page.getByTestId("acct-status")).toHaveText("Fully paid");
  await expect(page.getByTestId("acct-photos")).toHaveAttribute("href", /drive\.google\.com/);
  await expect(page.getByTestId("acct-pay")).toHaveCount(0);
});

test("pending payment hides the QR and offers a status check", async ({ page }) => {
  await mockApi(page, order({ status: "PENDING", claimedAmount: 7000 }));
  await login(page);
  await expect(page.getByTestId("acct-status")).toHaveText("Payment under review");
  await expect(page.getByTestId("acct-pay")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check status now" })).toBeVisible();
});

test("page has no horizontal overflow when signed in", async ({ page }) => {
  await mockApi(page, order());
  await login(page);
  await expect(page.getByTestId("acct-order")).toBeVisible();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("customer can submit payment proof from the account page", async ({ page }) => {
  let proof: { action: string; utr?: string; amount?: number; image?: { mime: string; data: string } } | null = null;
  await page.route("https://script.google.com/**", async (route) => {
    const body = JSON.parse(route.request().postData() || "{}");
    const reply = (j: unknown) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(j) });
    if (body.action === "lookup") return reply({ ok: true, data: { token: "tok", order: order() } });
    if (body.action === "submitProof") { proof = body; return reply({ ok: true, data: { order: order({ status: "PENDING", claimedAmount: 2000 }) } }); }
    return reply({ ok: true, data: { order: proof ? order({ status: "PENDING", claimedAmount: 2000 }) : order() } });
  });
  await login(page);
  await page.getByTestId("acct-proof-submit").click();
  await expect(page.getByText("Enter only the last 5 digits")).toBeVisible();
  await expect(page.getByText("Choose your payment screenshot.")).toBeVisible();
  await page.getByTestId("acct-mode-custom").check();
  await page.getByLabel("Amount paid (₹)").fill("99999");
  await page.getByLabel("UTR (last 5 digits)").fill("12345");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("Payment screenshot").setInputFiles({ name: "pay.png", mimeType: "image/png", buffer: png });
  await page.getByLabel("Amount paid (₹)").fill("2000");
  await page.getByTestId("acct-proof-submit").click();
  await expect(page.getByTestId("acct-status")).toHaveText("Payment under review");
  expect(proof).not.toBeNull();
  expect(proof!.utr).toBe("12345");
  expect(proof!.amount).toBe(2000);
  expect(proof!.image!.mime).toBe("image/jpeg");
});

const MS = (statuses: ("paid" | "proof_pending" | "due" | "upcoming")[]) =>
  [["Booking advance", 10, 1200], ["Photo delivery", 50, 6000], ["Video & album layout", 30, 3600], ["Album & frame delivery", 10, 1200]].map(([label, pct, amount], i) => ({
    key: `m${i}`, label: label as string, pct: pct as number, due: "Due by the invoice due date", amount: amount as number, paid: 0, status: statuses[i],
  }));

test("payment plan shows each milestone status and the photo lock", async ({ page }) => {
  await mockApi(page, order({ milestones: MS(["paid", "due", "upcoming", "upcoming"]), lockDelivery: true, photosUnlocked: false }));
  await login(page);
  const list = page.getByTestId("acct-milestones");
  await expect(list.locator("li")).toHaveCount(4);
  await expect(list.locator("li").nth(0)).toContainText("Paid");
  await expect(list.locator("li").nth(1)).toContainText("Due now");
  await expect(list.locator("li").nth(3)).toContainText("Upcoming");
  await expect(list).toContainText("gallery unlocks once the 50%");
  await expect(page.getByTestId("acct-photos")).toHaveCount(0);
});

test("album review appears at Customer review and sends the decision", async ({ page }) => {
  const calls: { action: string; decision?: string; comment?: string }[] = [];
  await mockApi(page, order({ stage: "Customer review" }), (b) => calls.push(b as never));
  await login(page);
  await expect(page.getByTestId("acct-album")).toBeVisible();
  await page.getByTestId("acct-album-comment").fill("Please swap page 3");
  await page.getByTestId("acct-album-send").click();
  await expect.poll(() => calls.find((c) => c.action === "albumReview")).toMatchObject({ decision: "comment", comment: "Please swap page 3" });
  await page.getByTestId("acct-album-approve").click();
  await expect.poll(() => calls.filter((c) => c.action === "albumReview").length).toBe(2);
});

test("album review is hidden outside the Customer review stage", async ({ page }) => {
  await mockApi(page, order({ stage: "Editing" }));
  await login(page);
  await expect(page.getByTestId("acct-order")).toBeVisible();
  await expect(page.getByTestId("acct-album")).toHaveCount(0);
});

const upiAmount = async (page: Page) => new URL((await page.getByTestId("acct-qr").getAttribute("data-upi"))!.replace("upi://", "https://x/")).searchParams.get("am");

test("QR carries the exact amount: full balance, next milestone and a custom amount", async ({ page }) => {
  await mockApi(page, order({ milestones: MS(["paid", "due", "upcoming", "upcoming"]).map((m, i) => (i === 1 ? { ...m, paid: 3800 } : m)), lockDelivery: true, photosUnlocked: false }));
  await login(page);
  // Photo delivery is due: 6000 - 3800 already paid = 2200 outstanding on that milestone
  await expect(page.getByTestId("acct-pay-amount")).toHaveText("Pay ₹2,200");
  await expect.poll(() => upiAmount(page)).toBe("2200.00");
  await page.getByTestId("acct-mode-full").check();
  await expect(page.getByTestId("acct-pay-amount")).toHaveText("Pay ₹7,000");
  await expect.poll(() => upiAmount(page)).toBe("7000.00");
  await page.getByTestId("acct-mode-custom").check();
  await expect(page.getByTestId("acct-qr")).toHaveCount(0);
  await page.getByLabel("Amount paid (₹)").fill("4000");
  await expect(page.getByTestId("acct-pay-amount")).toHaveText("Pay ₹4,000");
  await expect.poll(() => upiAmount(page)).toBe("4000.00");
  await expect(page.getByTestId("acct-proof-amount")).toHaveText("₹4,000");
  const link = await page.getByTestId("acct-qr").getAttribute("data-upi");
  expect(link).toContain("pa=7094295334%40okbizaxis");
  expect(link).toContain("tn=BCP-2026-0148");
  await page.getByLabel("Amount paid (₹)").fill("9999999");
  await expect(page.getByText("cannot be more than the balance")).toBeVisible();
  await expect(page.getByTestId("acct-qr")).toHaveCount(0);
});

test("login works with only the mobile number or only the booking reference", async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  await mockApi(page, order(), (b) => bodies.push(b as Record<string, unknown>));
  await page.goto("/account/");
  await page.getByLabel("Mobile number").fill("99999 99999");
  await page.getByTestId("acct-submit").click();
  await expect(page.getByTestId("acct-order")).toBeVisible();
  expect(bodies.find((b) => b.action === "lookup")).toMatchObject({ phone: "9999999999" });
  expect(bodies.find((b) => b.action === "lookup")?.ref).toBeUndefined();
  await page.getByTestId("acct-logout").click();
  await page.getByLabel("Booking reference").fill("BCP-2026-0148");
  await page.getByTestId("acct-submit").click();
  await expect(page.getByTestId("acct-order")).toBeVisible();
  const last = [...bodies].reverse().find((b) => b.action === "lookup");
  expect(last).toMatchObject({ ref: "BCP-2026-0148" });
  expect(last?.phone).toBeUndefined();
});

test("a short mobile number is rejected when no reference is given", async ({ page }) => {
  await mockApi(page, order());
  await page.goto("/account/");
  await page.getByLabel("Mobile number").fill("12345");
  await page.getByTestId("acct-submit").click();
  await expect(page.getByText("10-digit mobile number")).toBeVisible();
});

test("customer sees package details, additional items, and can download quotation and invoice", async ({ page }) => {
  const ms = [
    { key: "booking", label: "Booking advance", pct: 10, due: "Due on booking", amount: 1000, paid: 1000, status: "paid" },
    { key: "photos", label: "Photo delivery", pct: 50, due: "Due by the invoice due date", amount: 5000, paid: 4000, status: "due" },
    { key: "video", label: "Video & album layout", pct: 30, due: "Due by the invoice due date", amount: 3000, paid: 0, status: "upcoming" },
    { key: "album", label: "Album & frame delivery", pct: 10, due: "Due before print handover", amount: 3000, paid: 0, status: "upcoming" },
  ] as Order["milestones"];
  await mockApi(page, order({
    total: 12000, paid: 5000, balance: 7000, packageName: "Baby Shoot Gold", packageDetails: ["2 hour shoot", "30 edited photos"], packageTotal: 10000,
    items: [{ name: "Extra album sheet", qty: 4, price: 500, amount: 2000 }], extrasTotal: 2000, milestones: ms,
  }));
  await login(page);
  await expect(page.getByTestId("acct-package-name")).toHaveText("Baby Shoot Gold");
  await expect(page.getByTestId("acct-package")).toContainText("30 edited photos");
  await expect(page.getByTestId("acct-item")).toContainText("Extra album sheet");
  await expect(page.getByTestId("acct-item")).toContainText("2,000");
  await expect(page.getByTestId("acct-milestones")).toContainText("includes additional items");
  const [q] = await Promise.all([page.waitForEvent("download"), page.getByTestId("acct-quotation").click()]);
  expect(q.suggestedFilename()).toBe("BCP-Quotation-BCP-2026-0148.pdf");
  const [i] = await Promise.all([page.waitForEvent("download"), page.getByTestId("acct-invoice").click()]);
  expect(i.suggestedFilename()).toBe("BCP-Invoice-BCP-2026-0148.pdf");
});

test("orders without package details still show documents and no empty package section", async ({ page }) => {
  await mockApi(page, order());
  await login(page);
  await expect(page.getByTestId("acct-package")).toHaveCount(0);
  await expect(page.getByTestId("acct-items")).toHaveCount(0);
  await expect(page.getByTestId("acct-docs")).toBeVisible();
});

test("customer sees the studio message and what each payment delivers", async ({ page }) => {
  const ms = [
    { key: "booking", label: "Booking advance", pct: 10, due: "Due on booking", amount: 1200, paid: 1200, status: "paid", delivers: "Your date is reserved" },
    { key: "photos", label: "Photo delivery", pct: 50, due: "Due by the invoice due date", amount: 6000, paid: 3800, status: "due", delivers: "30 edited photos in a private gallery" },
  ] as Order["milestones"];
  await mockApi(page, order({ customerNote: "Your video will be ready by 12 Dec.", milestones: ms }));
  await login(page);
  await expect(page.getByTestId("acct-note")).toContainText("12 Dec");
  await expect(page.getByTestId("acct-delivers").nth(1)).toContainText("30 edited photos in a private gallery");
  await page.goto("/account/");
});

test("customer sees the committed package and the discount applied", async ({ page }) => {
  await mockApi(page, order({ total: 9000, paid: 900, balance: 8100, packageName: "Baby Shoot Package", packageDetails: ["Candid photography"], packageTotal: 10000, discount: { label: "Website offer", type: "percent", value: 10, amount: 1000 } }));
  await login(page);
  await expect(page.getByTestId("acct-saving")).toContainText("Website offer");
  await expect(page.getByTestId("acct-saving")).toContainText("10%");
  await expect(page.getByTestId("acct-saving")).toContainText("1,000");
  await expect(page.getByTestId("acct-discount")).toContainText("1,000");
  await expect(page.getByTestId("acct-order")).toContainText("10,000");
  await expect(page.getByTestId("acct-order")).toContainText("9,000");
});

test("customer sees cash payments and the studio's extra links", async ({ page }) => {
  await mockApi(page, order({ paid: 7000, balance: 5000, history: [{ kind: "earlier", at: "", amount: 5000, utr: "" }, { kind: "cash", at: "2026-11-20T06:30:00.000Z", amount: 2000, utr: "", note: "Paid at studio" }], links: [{ label: "Video", url: "https://youtu.be/abc" }, { label: "Album review", url: "https://example.com/album" }] }));
  await login(page);
  await expect(page.getByTestId("acct-cash")).toContainText("Cash received");
  await expect(page.getByTestId("acct-cash")).toContainText("Paid at studio");
  await expect(page.getByTestId("acct-cash")).toContainText("2026");
  await expect(page.getByTestId("acct-links").getByRole("link", { name: /Video/ })).toHaveAttribute("href", "https://youtu.be/abc");
  await expect(page.getByTestId("acct-links").getByRole("link", { name: /Album review/ })).toHaveCount(0);
});

test("phones get Save QR (and Share QR where supported) for the exact amount, under the QR", async ({ page }, info) => {
  await mockApi(page, order());
  await login(page);
  const apps = page.getByTestId("acct-upi-apps");
  if (info.project.name.startsWith("desktop") || info.project.name === "tablet-1024") { await expect(apps).toBeHidden(); return; }
  await expect(apps).toBeVisible();
  const amt = (await page.getByTestId("acct-pay-amount").innerText()).replace("Pay ", "");
  await expect(page.getByTestId("acct-qr-save")).toContainText(amt);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("acct-qr-save").click()]);
  expect(dl.suggestedFilename()).toMatch(/^BCP-pay-.+-\d+\.png$/);
  await expect(page.getByTestId("acct-qr-msg")).toContainText("QR saved");
  // no payment-app deep links (the UPI apps flag these as risky)
  await expect(page.locator('a[href^="upi:"], a[href^="gpay:"], a[href^="phonepe:"], a[href^="paytmmp:"]')).toHaveCount(0);
  // sits between the QR and the UPI id
  const qrBox = await page.locator("[data-testid=acct-pay] svg, [data-testid=acct-pay] img").first().boundingBox();
  const appsBox = await apps.boundingBox();
  const idBox = await page.getByTestId("acct-upi").boundingBox();
  expect(appsBox!.y).toBeGreaterThan(qrBox!.y);
  expect(appsBox!.y).toBeLessThan(idBox!.y);
  await page.getByTestId("acct-after-pay").click();
  await expect(page.getByTestId("acct-proof-form")).toBeInViewport();
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const GFILES = [
  { id: "IMG0000000001aaaa", name: "IMG_001.jpg", set: "", w: 6000, h: 4000, t: "https://lh3.googleusercontent.com/aaa" },
  { id: "IMG0000000002bbbb", name: "IMG_002.jpg", set: "", w: 4000, h: 6000, t: "https://lh3.googleusercontent.com/bbb" },
  { id: "IMG0000000003cccc", name: "M_001.jpg", set: "Mehendi", w: 6000, h: 4000, t: "https://lh3.googleusercontent.com/ccc" },
];
async function mockGallery(page: Page, o: Order) {
  const calls: { action: string; picks?: string[]; submit?: boolean; share?: string; name?: string; phone?: string }[] = [];
  await mockApi(page, o);
  await page.route("https://lh3.googleusercontent.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: PNG }));
  await page.route("https://script.google.com/**", async (route) => {
    const b = JSON.parse(route.request().postData() || "{}");
    const reply = (j: unknown) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(j) });
    if (b.action === "gallery") { calls.push(b); return reply({ ok: true, data: { files: GFILES, picks: ["IMG0000000002bbbb"], sentAt: "", album: (o.links || []).some((l) => l.inSite) ? { label: "Album review", files: [{ id: "ALB0000000001pg1", name: "Page_01.jpg", set: "", w: 5000, h: 3000, t: "https://lh3.googleusercontent.com/alb" }, { id: "ALB0000000002pg2", name: "Page_02.jpg", set: "", w: 5000, h: 3000, t: "https://lh3.googleusercontent.com/alb2" }] } : null } }); }
    if (b.action === "shareLink") return reply({ ok: true, data: { share: "SHARE1234567890ABCDEF" } });
    if (b.action === "guestGallery") { calls.push(b); return b.share === "SHARE1234567890ABCDEF" ? reply({ ok: true, data: { files: GFILES, title: "Priya Raman", eventType: "Baby Shoot" } }) : reply({ ok: false, error: "invalid_link", message: "This gallery link is not valid any more. Please ask for a new one." }); }
    if (b.action === "gallerySave") { calls.push(b); return reply({ ok: true, data: { picks: b.picks, sentAt: b.submit ? "2026-12-21T10:00:00.000Z" : "" } }); }
    return route.fallback();
  });
  return calls;
}
const galleryOrder = () => order({ status: "APPROVED", paid: 12000, balance: 0, hasGallery: true, photosUnlocked: true, driveUrl: "" });

test("the WhatsApp selection link (?gallery=1) opens the gallery right after sign-in", async ({ page }) => {
  await mockGallery(page, galleryOrder());
  await page.goto("/account/?ref=BCP-2026-0148&gallery=1");
  await page.getByLabel("Mobile number").fill("9999999999");
  await page.getByTestId("acct-submit").click();
  await expect(page.getByTestId("gallery")).toBeVisible();
});

test("customer opens the in-site gallery, selects favourites (auto-saved) and sends the selection; no Drive link is shown", async ({ page }) => {
  const calls = await mockGallery(page, galleryOrder());
  await login(page);
  await expect(page.getByTestId("acct-photos")).toHaveCount(0);
  await expect(page.locator('a[href*="drive.google.com"]')).toHaveCount(0);
  await page.getByTestId("acct-gallery").click();
  await expect(page.getByTestId("gallery")).toBeVisible();
  await expect(page.getByTestId("gallery-count")).toContainText("3 photos");
  await expect(page.getByTestId("gallery-photo")).toHaveCount(3);
  await expect(page.getByTestId("gallery-selected")).toContainText("1 selected");
  // floating Album selection / Send to studio button follows the page and opens the send dialog
  await expect(page.getByTestId("gallery-fab")).toContainText("Send to studio");
  await page.getByTestId("gallery-fab").click();
  await expect(page.getByTestId("gallery-dlg-album")).toBeVisible();
  await page.getByTestId("gallery-dlg-album-scrim").click({ position: { x: 4, y: 4 } });
  await expect(page.getByTestId("gallery-dlg-album")).toHaveCount(0);
  // sets: Mehendi tab filters
  await page.getByRole("tab", { name: /^Mehendi/ }).click();
  await expect(page.getByTestId("gallery-photo")).toHaveCount(1);
  await page.getByRole("tab", { name: /^All/ }).click();
  await page.getByTestId("gallery-heart").first().click();
  await expect(page.getByTestId("gallery-selected")).toContainText("2 selected");
  await expect.poll(() => calls.some((c) => c.action === "gallerySave" && !c.submit && c.picks?.length === 2)).toBe(true);
  await expect(page.getByTestId("gallery-count")).toContainText("Selection saved");
  await page.getByTestId("gallery-sort-za").click();
  await expect(page.getByTestId("gallery-photo").first()).toHaveAttribute("aria-label", /M_001/);
  await page.getByTestId("gallery-sort-az").click();
  await expect(page.getByTestId("gallery-photo").first()).toHaveAttribute("aria-label", /IMG_001/);
  await page.getByTestId("gallery-sort-orig").click();
  await page.getByTestId("gallery-selection").click();
  await expect(page.getByTestId("gallery-album-list").locator("li")).toHaveCount(2);
  const tiles = await page.getByTestId("gallery-album-list").locator("li").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  for (const [w, h] of tiles) expect(Math.abs(w - h)).toBeLessThanOrEqual(1);
  await page.getByTestId("gallery-album-remove").first().click();
  await expect(page.getByTestId("gallery-album-list").locator("li")).toHaveCount(1);
  await page.getByTestId("gallery-dlg-album-close").click();
  await page.getByTestId("gallery-heart").first().click();
  await page.getByTestId("gallery-selection").click();
  await page.getByTestId("gallery-send").click();
  await expect(page.getByTestId("gallery-send")).toContainText("Send again");
  expect(calls.some((c) => c.action === "gallerySave" && c.submit === true && c.picks?.length === 2)).toBe(true);
  await page.getByTestId("gallery-dlg-album-close").click();
  await expect(page.getByTestId("gallery-selected")).toContainText("Sent to studio");
  await page.getByTestId("gallery-close").click();
  await expect(page.getByTestId("gallery")).toHaveCount(0);
});

test("gallery viewer: next photo, select, download one photo and a zip of the selection", async ({ page }) => {
  await mockGallery(page, galleryOrder());
  await login(page);
  await page.getByTestId("acct-gallery").click();
  await page.getByTestId("gallery-photo").first().click();
  await expect(page.getByTestId("gallery-viewer-title")).toContainText("IMG_001.jpg · 1 / 3");
  await page.getByTestId("gallery-next").click();
  await expect(page.getByTestId("gallery-viewer-title")).toContainText("IMG_002.jpg");
  await expect(page.getByTestId("gallery-viewer-heart")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("gallery-zoom-in").click();
  await expect(page.getByTestId("gallery-zoom-level")).toHaveText("175%");
  const zw = await page.getByTestId("gallery-viewer-img").evaluate((e) => e.getBoundingClientRect().width / (e.parentElement as HTMLElement).clientWidth);
  expect(zw).toBeGreaterThan(1.6);
  await page.getByTestId("gallery-zoom-out").click();
  await expect(page.getByTestId("gallery-zoom-level")).toHaveText("100%");
  await page.getByTestId("gallery-viewer-img").dblclick();
  await expect(page.getByTestId("gallery-zoom-level")).toHaveText("250%");
  await page.getByTestId("gallery-zoom-out").click(); await page.getByTestId("gallery-zoom-out").click();
  await page.getByTestId("gallery-viewer-download").click();
  await expect(page.getByTestId("gallery-viewer-menu")).toContainText("For social media");
  const [one] = await Promise.all([page.waitForEvent("download"), page.getByTestId("gallery-viewer-dl-original").click()]);
  expect(one.suggestedFilename()).toBe("IMG_002.jpg");
  await page.getByTestId("gallery-viewer-download").click();
  const [soc] = await Promise.all([page.waitForEvent("download"), page.getByTestId("gallery-viewer-dl-social").click()]);
  expect(soc.suggestedFilename()).toBe("IMG_002-social.jpg");
  await page.getByTestId("gallery-viewer-close").click();
  await page.getByTestId("gallery-download").click();
  await page.getByTestId("gallery-download-selected").click();
  const [zip] = await Promise.all([page.waitForEvent("download"), page.getByTestId("gallery-download-go").click()]);
  expect(zip.suggestedFilename()).toBe("Album-selection.zip");
  await expect(page.getByTestId("gallery-note")).toContainText("downloading");
});

test("gallery shows a friendly error and stays closed-able when the photos cannot load", async ({ page }) => {
  await mockApi(page, galleryOrder());
  await page.route("https://script.google.com/**", async (route) => {
    const b = JSON.parse(route.request().postData() || "{}");
    if (b.action === "gallery") return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: false, error: "gallery_unavailable", message: "The photo gallery could not be loaded right now. Please try again in a moment." }) });
    return route.fallback();
  });
  await login(page);
  await page.getByTestId("acct-gallery").click();
  await expect(page.getByTestId("gallery-error")).toContainText("could not be loaded");
  await page.getByTestId("gallery-close").click();
  await expect(page.getByTestId("gallery")).toHaveCount(0);
});

test("gallery follows the BCP design: logo header, cover, toolbar, contact and share dialogs", async ({ page }) => {
  await mockGallery(page, galleryOrder());
  await login(page);
  await page.getByTestId("acct-gallery").click();
  await expect(page.getByTestId("gallery").locator("img[src*='bcp-logo']").first()).toBeVisible();
  await expect(page.getByTestId("gallery-hero")).toContainText("3 photos");
  await expect(page.getByTestId("gallery-filters")).toContainText("Mehendi");
  expect(await page.getByTestId("gallery-cols").evaluate((e) => getComputedStyle(e).display)).toBe("flex");
  // reading order is left to right: the first three photos sit side by side on one row
  const xs = await page.getByTestId("gallery-photo").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(new Set(xs).size).toBeGreaterThan(1);
  const a = await page.getByRole("button", { name: /IMG_001/ }).first().boundingBox();
  const b = await page.getByRole("button", { name: /IMG_002/ }).first().boundingBox();
  expect(b!.x).toBeGreaterThan(a!.x); // photo 2 is to the right of photo 1 ...
  expect(Math.abs(b!.y - a!.y)).toBeLessThan(4); // ... on the same row
  await page.screenshot({ path: "/tmp/gal-new.png" });
  await expect(page.getByTestId("gallery-actions")).toContainText("Album selection");
  // the toolbar stays pinned to the top while the photos scroll
  expect(await page.getByTestId("gallery-sticky").evaluate((e) => { const c = getComputedStyle(e); return `${c.position}/${c.top}`; })).toBe("sticky/0px");
  await page.getByTestId("gallery-share").click();
  await expect(page.getByTestId("gallery-qr")).toBeVisible();
  await page.getByTestId("gallery-dlg-share-close").click();
  await page.getByTestId("gallery-download").click();
  await expect(page.getByTestId("gallery-size-original")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("gallery-dlg-download-close").click();
  await page.locator("[data-testid=gallery-contact]:visible, [data-testid=gallery-contact-m]:visible").first().click();
  await expect(page.getByTestId("gallery-dlg-contact")).toContainText("70942 95334");
  await expect(page.getByTestId("gallery-dlg-contact")).toContainText("balloonconnectcbe@gmail.com");
});

test("sharing: the customer gets a friends-and-family link; a guest must give name and number, then the gallery opens without picking tools", async ({ page }) => {
  const calls = await mockGallery(page, galleryOrder());
  await login(page);
  await page.getByTestId("acct-gallery-share").click();
  await expect(page.getByTestId("gallery-dlg-share")).toBeVisible();
  await expect(page.getByTestId("gallery-copy-link")).toBeVisible();
  await expect(page.getByTestId("gallery-dlg-share").getByRole("link")).toHaveCount(0);
  await expect(page.getByTestId("gallery-qr")).toBeVisible();
  await page.getByTestId("gallery-dlg-share-close").click();
  await page.getByTestId("gallery-close").click();
  // a visitor opens the shared link
  await page.goto("/gallery/?g=SHARE1234567890ABCDEF");
  await expect(page.getByTestId("guest-form")).toBeVisible();
  await expect(page.getByRole("button", { name: /skip/i })).toHaveCount(0);
  await page.getByTestId("guest-submit").click();
  await expect(page.getByTestId("guest-error")).toBeVisible();
  await page.getByLabel("Your name").fill("Ravi");
  await page.getByLabel("Mobile number").fill("98765 00000");
  await page.getByTestId("guest-submit").click();
  await expect(page.getByTestId("gallery")).toBeVisible();
  await expect(page.getByTestId("gallery-photo")).toHaveCount(3);
  await expect(page.getByTestId("gallery-heart")).toHaveCount(0);
  await expect(page.getByTestId("gallery-selection")).toHaveCount(0);
  expect(calls.find((c) => c.action === "guestGallery")).toMatchObject({ share: "SHARE1234567890ABCDEF", name: "Ravi", phone: "9876500000" });
});

test("a gallery link without a key asks for the link again", async ({ page }) => {
  await page.goto("/gallery/");
  await expect(page.getByTestId("guest-nolink")).toBeVisible();
});

test("customer sees the delivery checklist with what is done", async ({ page }) => {
  await mockApi(page, order({ checklist: [{ t: "Photos edited", d: true, at: "2026-12-20T10:00:00.000Z" }, { t: "Album delivered", d: false, at: "" }] }));
  await login(page);
  await expect(page.getByTestId("acct-checklist-progress")).toContainText("1 of 2 done");
  await expect(page.getByTestId("acct-check-item")).toHaveCount(2);
  await expect(page.getByTestId("acct-check-item").first()).toHaveAttribute("data-done", "1");
});

test("portal hides the Photos and album links; the album review link appears in the gallery", async ({ page }) => {
  await mockGallery(page, { ...galleryOrder(), links: [{ label: "Photos", url: "https://drive.google.com/drive/folders/ABC1234567" }, { label: "Album review", url: "https://example.com/album" }, { label: "Reel", url: "https://example.com/reel" }] } as Order);
  await login(page);
  const links = page.getByTestId("acct-links");
  await expect(links.getByRole("link", { name: /Reel/ })).toBeVisible();
  await expect(links.getByRole("link", { name: /Photos/ })).toHaveCount(0);
  await expect(links.getByRole("link", { name: /Album review/ })).toHaveCount(0);
  await page.getByTestId("acct-gallery").click();
  await expect(page.getByTestId("gallery-album-review")).toHaveAttribute("href", "https://example.com/album");
});

test("an album-review Drive folder opens inside the gallery as its own tab, without picking tools or a Drive link", async ({ page }) => {
  await mockGallery(page, { ...galleryOrder(), links: [{ label: "Album review", url: "", inSite: true }] } as Order);
  await login(page);
  await expect(page.getByTestId("acct-links")).toHaveCount(0);
  await page.getByTestId("acct-gallery").click();
  await expect(page.getByTestId("gallery-photo")).toHaveCount(3);
  await page.getByTestId("gallery-view-album").click();
  await expect(page.getByTestId("gallery-photo")).toHaveCount(2);
  await expect(page.getByTestId("gallery-heart")).toHaveCount(0);
  await expect(page.getByTestId("gallery-selection")).toHaveCount(0);
  await expect(page.locator('a[href*="drive.google.com"]')).toHaveCount(0);
  await page.getByTestId("gallery-photo").first().click();
  await expect(page.getByTestId("gallery-viewer-title")).toContainText("Page_01.jpg");
  await expect(page.getByTestId("gallery-viewer-heart")).toHaveCount(0);
  await page.getByTestId("gallery-viewer-close").click();
  await page.getByTestId("gallery-view-photos").click();
  await expect(page.getByTestId("gallery-photo")).toHaveCount(3);
});
