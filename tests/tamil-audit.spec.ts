import { test, expect, type Page } from "@playwright/test";

/** In Tamil mode, visible text should not contain untranslated English words (brand names, phone numbers, emails, handles excepted). */
const ALLOWED = new Set(["balloon", "connect", "photography", "bcp", "whatsapp", "instagram", "gmail", "com", "insta360", "upi", "qr", "google", "pay", "phonepe", "paytm", "pdf", "utr", "vignesh", "kannan", "meta", "ig", "ai", "dm", "ok", "udumalaipet", "balloon_connect_photography", "spl", "tamil", "nadu", "english", "insta", "language", "bangalore", "coimbatore", "msme", "udyam", "tn"]);

async function offenders(page: Page): Promise<string[]> {
  const text = await page.evaluate(() => {
    const out: string[] = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = w.nextNode())) {
      const el = (n as Text).parentElement;
      if (!el || ["SCRIPT", "STYLE", "NOSCRIPT"].includes(el.tagName)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const t = (n.textContent || "").trim();
      if (t) out.push(t);
    }
    // placeholders, aria-labels
    document.querySelectorAll("[placeholder],[aria-label]").forEach((e) => {
      const p = e.getAttribute("placeholder"); const a = e.getAttribute("aria-label");
      if (p) out.push(p); if (a) out.push(a);
    });
    return out;
  });
  const bad = new Set<string>();
  for (const t of text) {
    const words = t.replace(/https?:\S+|\S+@\S+|@\S+/g, " ").match(/[A-Za-z][A-Za-z'’]{2,}/g) || [];
    if (words.some((x) => !ALLOWED.has(x.toLowerCase()))) bad.add(t.length > 90 ? t.slice(0, 90) + "…" : t);
  }
  return [...bad];
}

const PAGES = ["/", "/about/", "/contact/", "/privacy/", "/terms/", "/collections/", "/collections/wedding/", "/collections/films/", "/collections/albums-prints/", "/build-your-package/", "/account/"];

test.describe("Tamil audit", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem("bcp-lang", "ta"); localStorage.setItem("cookie-consent-v1", "essential"); localStorage.setItem("bcp-offer-v1", String(Date.now() + 1e10)); } catch {} });
  });
  for (const path of PAGES) {
    test(`no English left on ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.waitForTimeout(1200);
      const bad = await offenders(page);
      console.log(`AUDIT ${path}:\n  ` + bad.join("\n  "));
      expect(bad, `untranslated on ${path}`).toEqual([]);
    });
  }
  test("package cards expanded + chat", async ({ page }) => {
    await page.goto("/build-your-package/");
    for (const b of await page.getByTestId("package-details-btn").all()) await b.click();
    await page.waitForTimeout(500);
    const bad1 = await offenders(page);
    console.log("AUDIT packages expanded:\n  " + bad1.join("\n  "));
    await page.getByTestId("hero-build").click();
    await page.getByTestId("fc-contact-name").fill("Priya");
    await page.getByTestId("fc-contact-mobile").fill("9876543210");
    await page.getByTestId("fc-contact-submit").click();
    await page.waitForTimeout(600);
    const bad2 = await offenders(page);
    console.log("AUDIT chat:\n  " + bad2.join("\n  "));
    expect([...bad1, ...bad2]).toEqual([]);
  });
});
