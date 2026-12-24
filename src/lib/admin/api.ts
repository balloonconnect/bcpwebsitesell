import { call as rawCall, ApiError, type Order } from "@/lib/account/api";

async function call<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  try { return await rawCall<T>(action, payload); } catch (e) {
    if (e instanceof ApiError && (e as ApiError & { code?: string }).code === "unknown_action") throw new ApiError("unknown_action", "The studio backend (Apps Script) has not been updated for this feature yet. Publish the latest Code.gs as a new version, then try again.");
    throw e;
  }
}

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "709434409817-6hq6c3f1q9g1bcj0on3dcnuos9n7tjlp.apps.googleusercontent.com";

export type AdminOrder = Order & {
  phone: string;
  email: string;
  stage: string;
  eventDateRaw: string;
  hasProof: boolean;
  duplicateUtrRefs: string[];
  driveUnlock?: number;
  allocation?: Allocation;
  /** What the customer wrote (album approval / change requests), oldest first, and how many the admin hasn't read. */
  customerNotes?: { at: string; kind: "approve" | "changes" | "selection"; text: string }[];
  unreadNotes?: number;
  selectionCount?: number;
  guests?: { name: string; phone: string; at: string; visits: number }[];
  selectionSentAt?: string;
  ledger: { at: string; amount: number; utr: string; by: string; note?: string; mode?: string; pct?: number }[];
  deliveryBlockers?: string[];
  albumApprovedAt?: string;
};

export const STATUS_TEXT: Record<Order["status"], string> = {
  NOT_SUBMITTED: "No payment submitted",
  PENDING: "Needs review",
  NEEDS_CORRECTION: "Needs correction",
  PARTIALLY_PAID: "Part paid",
  APPROVED: "Fully paid",
};

export type BackupStatus = { scheduled: boolean; last: { at: string; ok: boolean; url?: string; rootUrl?: string; error?: string; counts?: Record<string, number> } | null };
export const backupNow = (idToken: string) => call<BackupStatus>("admin.backupNow", { idToken });
export const listOrders = (idToken: string) => call<{ admin: string; stages: string[]; orders: AdminOrder[]; nextRef?: string; guestSheetUrl?: string; backup?: BackupStatus }>("admin.orders", { idToken });
export const getProof = (idToken: string, ref: string) => call<{ mime: string; data: string }>("admin.proof", { idToken, ref });
export const decide = (idToken: string, p: { ref: string; decision: "approve" | "reject"; note?: string; driveUrl?: string; verifiedAmount?: number; verified?: boolean }) =>
  call<{ order: AdminOrder }>("admin.decide", { idToken, ...p });
export const setStage = (idToken: string, ref: string, stage: string) => call<{ stage: string }>("admin.setStage", { idToken, ref, stage });

export type OrderForm = {
  existing: boolean;
  reference: string;
  customerName: string;
  phone: string;
  email: string;
  eventType: string;
  eventDate: string; // yyyy-mm-dd
  packageName: string;
  packageDetails: string; // one inclusion per line
  packageTotal: string;
  items: { name: string; qty: string; price: string }[];
  discount: { label: string; type: "percent" | "amount"; value: string };
  customerNote: string;
  links: { label: string; url: string; unlock?: number }[];
  /** 1–4: which payment level releases the photos link (2 = 10%+50%). */
  driveUnlock: number;
  /** Percent for each of the four payment stages, as typed (must total 100). */
  payPlan: string[];
  deliveryPlan: Record<"booking" | "photos" | "video" | "album", string>;
  paid: string;
  stage: string;
  driveUrl: string;
};
export const saveOrder = (idToken: string, f: OrderForm) => call<{ order: AdminOrder }>("admin.saveOrder", { idToken, ...f });

export type DetailsForm = Pick<OrderForm, "packageName" | "packageDetails" | "packageTotal" | "items" | "discount" | "customerNote" | "deliveryPlan" | "links" | "driveUnlock" | "payPlan">;
export const saveDetails = (idToken: string, ref: string, f: DetailsForm) => call<{ order: AdminOrder }>("admin.saveDetails", { idToken, ref, ...f });

import type { PackageConcept } from "@/data/pricing";
import type { ItemPrice } from "@/data/itemPrices";
export type AdminCatalog = { packages: PackageConcept[] | null; prices: ItemPrice[] | null; packagesUpdatedAt: string; pricesUpdatedAt: string };
export const uploadImage = (idToken: string, p: { mime: string; data: string }) => call<{ url: string }>("admin.uploadImage", { idToken, ...p });
export const getCatalog = (idToken: string) => call<AdminCatalog>("admin.catalog", { idToken });
export const saveCatalog = <K extends "packages" | "prices">(idToken: string, kind: K, data: K extends "packages" ? PackageConcept[] : ItemPrice[]) =>
  call<{ kind: K; data: typeof data; updatedAt: string }>("admin.saveCatalog", { idToken, kind, data });

export const recordCash = (idToken: string, ref: string, p: { amount: string; note: string; date: string }) => call<{ order: AdminOrder }>("admin.recordCash", { idToken, ref, ...p });

/* ── shoots, team and expenses ── */
export type WorkStatus = "Not started" | "In progress" | "Done";
export const WORK_STATUS: WorkStatus[] = ["Not started", "In progress", "Done"];
export type Allocation = { shoot: string[]; shootTime: string; venue: string; design: string; video: string; shootStatus: WorkStatus; designStatus: WorkStatus; videoStatus: WorkStatus; note: string };
export const EMPTY_ALLOCATION: Allocation = { shoot: [], shootTime: "", venue: "", design: "", video: "", shootStatus: "Not started", designStatus: "Not started", videoStatus: "Not started", note: "" };
export type TeamMember = { name: string; role: string };
export type Expense = { id: string; date: string; category: string; amount: number; vendor: string; mode: string; note: string; by: string };
export const EXPENSE_CATEGORIES = ["Equipment", "Travel", "Team / freelancer pay", "Printing & albums", "Editing", "Rent", "Marketing", "Software", "Food", "Other"];

export const getTeam = (idToken: string) => call<{ team: TeamMember[] }>("admin.team", { idToken });
export const saveTeam = (idToken: string, team: TeamMember[]) => call<{ team: TeamMember[] }>("admin.saveTeam", { idToken, team });
export const saveAllocation = (idToken: string, ref: string, allocation: Allocation) => call<{ allocation: Allocation }>("admin.saveAllocation", { idToken, ref, allocation });
export const getExpenses = (idToken: string) => call<{ expenses: Expense[] }>("admin.expenses", { idToken });
export const saveExpense = (idToken: string, e: Partial<Omit<Expense, "amount">> & { date: string; amount: string | number }) => call<{ id: string }>("admin.saveExpense", { idToken, ...e });
export const deleteExpense = (idToken: string, id: string) => call<{ id: string }>("admin.deleteExpense", { idToken, id });

export const deleteOrder = (idToken: string, ref: string, confirm: string) => call<{ deleted: string; backupTo: string[]; emailed: boolean; emailStatus: string; driveUrl: string; files: number }>("admin.deleteOrder", { idToken, ref, confirm });

export type GalleryPick = { id: string; name: string; set: string; t: string };
export const galleryPicks = (idToken: string, ref: string) => call<{ picks: GalleryPick[]; missing: number; sentAt: string; total: number }>("admin.galleryPicks", { idToken, ref });
export const markNotesSeen = (idToken: string, ref: string) => call<{ ref: string }>("admin.markNotesSeen", { idToken, ref });

export const deletePayment = (idToken: string, ref: string, p: { at: string; amount: number; utr: string }) => call<{ order: AdminOrder }>("admin.deletePayment", { idToken, ref, ...p });

export type CheckItem = { t: string; d: boolean; at?: string };
export const saveChecklist = (idToken: string, ref: string, checklist: CheckItem[]) => call<{ ref: string; checklist: { t: string; d: boolean; at: string }[] }>("admin.saveChecklist", { idToken, ref, checklist });
