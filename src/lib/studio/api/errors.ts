/** Turn a database or network error into a sentence a studio owner understands. */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e || "");
  const m = raw.toLowerCase();
  if (m.includes("overpaid")) return "Verified payments would be more than the order value. Check the amount.";
  if (m.includes("payments_utr_once") || m.includes("duplicate key") || m.includes("already verified")) return "This UTR is already verified on another payment.";
  if (m.includes("plan_limit_orders")) return "This plan's monthly order limit is reached. Upgrade the plan to add more bookings.";
  if (m.includes("plan_limit_admins")) return "This plan's admin login limit is reached. Upgrade the plan to add people.";
  if (m.includes("last_owner")) return "A studio needs at least one owner.";
  if (m.includes("skipped_stage")) return "Move a booking one step at a time.";
  if (m.includes("bad_phone")) return "Enter a 10-digit mobile number.";
  if (m.includes("forbidden") || m.includes("row-level security") || m.includes("not_pending_or_forbidden") || m.includes("permission denied")) return "Your role cannot do this, or it was already done.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Could not reach the server. Check the internet connection and try again.";
  if (m.includes("invalid") && m.includes("token")) return "That code is wrong or has expired. Ask for a new one.";
  return "Something went wrong. Please try again.";
}
