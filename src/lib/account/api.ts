/** Customer portal API — talks to the same Google Apps Script backend as the BCP Photo Delivery Portal.
 *  These values are public (they are visible on the payment portal too); nothing here is a secret. */
export const PORTAL = {
  apiUrl: process.env.NEXT_PUBLIC_PORTAL_API_URL || "https://script.google.com/macros/s/AKfycbzJBwYYtakqoNDD2MazNwtqD8vTAbmyK6Eh77B5oXAF1CqEg9cQwFnWtnhu_ntTJxOr/exec",
  upiId: "7094295334@okbizaxis",
  payee: "Balloon Connect Photography",
  qrImage: "/brand/upi-qr.png",
  /** The BCP Photo Delivery Portal, where customers upload payment proof. */
  proofUrl: process.env.NEXT_PUBLIC_PROOF_URL || "https://bcppaymemt.vercel.app/",
};

export type OrderStatus = "NOT_SUBMITTED" | "PENDING" | "NEEDS_CORRECTION" | "PARTIALLY_PAID" | "APPROVED";

export type OrderItem = { name: string; qty: number; price: number; amount: number };

export type Order = {
  reference: string;
  /** Package the customer booked, and what it includes (one line each). */
  packageName?: string;
  packageDetails?: string[];
  /** Package price, before extra items. */
  packageTotal?: number;
  /** Extra items the studio added after booking (e.g. extra album sheets). */
  items?: OrderItem[];
  extrasTotal?: number;
  /** A message from the studio to the customer, and what each payment stage delivers. */
  /** Discount applied to the package price (label shown to the customer). */
  discount?: { label: string; type: "percent" | "amount"; value: number; amount: number };
  customerNote?: string;
  deliveryPlan?: Record<"booking" | "photos" | "video" | "album", string>;
  customerName: string;
  eventType: string;
  eventDate: string; // "dd MMM yyyy" or free text from the sheet
  total: number;
  paid: number;
  balance: number;
  status: OrderStatus;
  /** Production stage set by the studio (e.g. "Editing"); empty when none is recorded. */
  stage?: string;
  utr: string;
  submittedAt: string;
  claimedAmount: number;
  history: { kind: "verified" | "earlier" | "pending" | "correction" | "cash"; at: string; amount: number; utr: string; note?: string; /** UPI or Cash */ mode?: string; /** Share of the order total, in percent */ pct?: number }[];
  /** Extra delivery links added by the studio. A locked link has no url until its payment rule is met. */
  links?: { label: string; url: string; locked?: boolean; unlockText?: string; unlock?: number; inSite?: boolean }[];
  /** Payment rule that releases the photos link (e.g. "10% + 50% (photo delivery)"). */
  driveUnlockText?: string;
  reviewNote: string;
  driveUrl: string;
  /** The photos are a Drive folder shown as an in-site gallery (the Drive link itself is never sent to the customer). */
  hasGallery?: boolean;
  selectionCount?: number;
  selectionSentAt?: string;
  /** What the studio has done / still has to do for this package (ticked by the studio). */
  checklist?: { t: string; d: boolean; at: string }[];
  /** 10 / 50 / 30 / 10 payment split, paid in order against the running total. */
  milestones?: Milestone[];
  /** Percent split of the four payment stages (totals 100; the standard split is 10/50/30/10). */
  payPlan?: number[];
  /** True once the photo-delivery milestone is paid (or Lock delivery is off). */
  photosUnlocked?: boolean;
  lockDelivery?: boolean;
  albumApproved?: boolean;
  albumComment?: string;
};

export type Milestone = {
  key: string; label: string; pct: number; due: string; amount: number; paid: number;
  /** What the customer receives once this stage is paid (set by the studio; a default is used when blank). */
  delivers?: string;
  status: "paid" | "proof_pending" | "due" | "upcoming";
};

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function call<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  let res: Response;
  try {
    // text/plain keeps this a "simple" request, so the browser skips the CORS preflight Apps Script cannot answer.
    res = await fetch(PORTAL.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, ...payload }),
      signal: ctrl.signal,
      redirect: "follow",
      credentials: "omit",
    });
  } catch (e) {
    throw new ApiError("network", (e as Error)?.name === "AbortError" ? "The request timed out. Please try again." : "We couldn't reach the server. Check your internet connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  let body: { ok: boolean; data?: T; error?: string; message?: string };
  try {
    body = await res.json();
  } catch {
    throw new ApiError("bad_response", "The server sent an unexpected response. Please try again.");
  }
  if (!body.ok) throw new ApiError(body.error || "error", body.message || "Something went wrong. Please try again.");
  return body.data as T;
}

/** Either the booking reference or the mobile number is enough; if both are sent, both must match. */
export const lookupOrder = (ref: string, phone: string) => call<{ token: string; order: Order }>("lookup", { ref: ref || undefined, phone: phone || undefined });
export type ProofInput = { token: string; utr: string; amount?: number; image: { mime: string; data: string } };
export const submitProof = (p: ProofInput) => call<{ order: Order }>("submitProof", p);
export const albumReview = (token: string, decision: "approve" | "comment", comment = "") => call<{ order: Order }>("albumReview", { token, decision, comment });
export const fetchStatus = (token: string) => call<{ order: Order }>("status", { token });

/** One photo in the customer's in-site gallery. `t` is the base image address; add `=w480`, `=w1600` or `=s0` (original) for a size. */
export type GalleryFile = { id: string; name: string; set: string; w: number; h: number; t: string };
export const fetchGallery = (token: string) => call<{ files: GalleryFile[]; picks: string[]; sentAt: string; album?: { label: string; files: GalleryFile[] } | null }>("gallery", { token });
export const saveGallery = (token: string, picks: string[], submit = false) => call<{ picks: string[]; sentAt: string }>("gallerySave", { token, picks, submit });
export const shareLink = (token: string) => call<{ share: string }>("shareLink", { token });
export const guestGallery = (share: string, name: string, phone: string) => call<{ files: GalleryFile[]; title: string; eventType: string }>("guestGallery", { share, name, phone });
export const photoUrl = (f: GalleryFile, size: number | "full") => (f.t ? `${f.t}=${size === "full" ? "s0" : `w${size}`}` : "");

/** "20 Nov 2026, 5:30 pm" in Indian time. */
export const fmtDateTime = (iso: string) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "");
export const inr = (n: number) => { const v = Number(n || 0); return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); };

export function upiLink(order: Pick<Order, "reference" | "balance">, amount = order.balance) {
  const p = new URLSearchParams({ pa: PORTAL.upiId, pn: PORTAL.payee, am: Number(amount).toFixed(2), cu: "INR", tn: order.reference });
  return "upi://pay?" + p.toString().replace(/\+/g, "%20");
}

export const proofLink = (reference: string) => `${PORTAL.proofUrl}?ref=${encodeURIComponent(reference)}`;

/** Album-review links are shown inside the photo gallery; photo links never (the gallery is the photo view). */
export const isAlbumLink = (label: string) => /album|review/i.test(label || "");
export const isPhotoLink = (l: { label: string; url?: string }) => /^photos?$/i.test((l.label || "").trim()) || /drive\.google\.com\/drive\/folders\//.test(l.url || "");
