/** Referral codes between studios. The reward amounts are proposals; change them here. */
export const REFERRAL = { friendDiscountRupees: 500, referrerCreditMonths: 1 };

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

/** Stable code for a studio, for example STU-7K2M. The same slug always gives the same code. */
export function referralCode(slug: string): string {
  let h = hash("ref:" + slug.toLowerCase()), out = "";
  for (let i = 0; i < 4; i++) { out += ALPHABET[h % ALPHABET.length]; h = Math.floor(h / ALPHABET.length) || hash(out + slug); }
  return "STU-" + out;
}

export const isReferralCode = (c: string) => /^STU-[A-HJKMNP-Z2-9]{4}$/.test(c.trim().toUpperCase());

/** Whether `code` is a valid code of some other studio in `knownSlugs`; a studio cannot refer itself. */
export function resolveReferral(code: string, ownSlug: string, knownSlugs: string[]): string | null {
  const c = code.trim().toUpperCase();
  if (!isReferralCode(c)) return null;
  const hit = knownSlugs.find((s) => referralCode(s) === c);
  return hit && hit !== ownSlug ? hit : null;
}
