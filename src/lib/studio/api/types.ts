import type { BoardStage } from "../features/board";
import type { Backup } from "../features/backup";
import type { Role } from "../features/roles";
import type { PlanId, Usage } from "../plans-types";

export type Me = { email: string; role: Role; studio: { id: string; slug: string; name: string; plan: PlanId; planEndsAt: string } };
export type OrderRow = { id: string; reference: string; customerName: string; phone: string; eventType: string; eventDate: string; packageName: string; total: number; paid: number; stage: BoardStage; deliveredAt: string; reviewSentAt: string };
export type PaymentRow = { id: string; orderId: string; reference: string; customerName: string; amount: number; utr: string; mode: "UPI" | "Cash" | "Bank"; status: "pending" | "verified" | "rejected"; paidOn: string };
export type ExpenseRow = { id: string; date: string; amount: number; category: string; note: string };
export type MemberRow = { email: string; role: Role; pending: boolean };
export type NewOrder = { customerName: string; phone: string; eventType: string; eventDate: string; packageName: string; total: number };

/** Everything the admin app needs. The live version talks to Supabase; the demo version keeps data in memory. */
export interface StudioApi {
  readonly mode: "demo" | "live";
  /** The signed-in person and their studio, or null when signed out or not a member of any studio. */
  me(): Promise<Me | null>;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  orders(): Promise<OrderRow[]>;
  createOrder(n: NewOrder): Promise<OrderRow>;
  setStage(orderId: string, stage: BoardStage): Promise<void>;
  payments(): Promise<PaymentRow[]>;
  /** Staff enter a payment they have already checked; it is verified straight away. */
  recordPayment(orderId: string, amount: number, mode: "UPI" | "Cash" | "Bank", utr: string): Promise<void>;
  decidePayment(paymentId: string, decision: "verified" | "rejected", amount?: number): Promise<void>;
  expenses(): Promise<ExpenseRow[]>;
  addExpense(e: Omit<ExpenseRow, "id">): Promise<void>;
  members(): Promise<MemberRow[]>;
  invite(email: string, role: Role): Promise<void>;
  removeMember(email: string): Promise<void>;
  usage(): Promise<Usage>;
  backup(): Promise<Backup>;
  sentReminders(): Promise<Set<string>>;
  markReminderSent(orderId: string, key: string): Promise<void>;
  markReviewSent(orderId: string): Promise<void>;
}
