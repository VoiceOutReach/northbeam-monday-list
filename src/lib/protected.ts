import { RULES } from "./config";
import { addMonths, isoDate, parseDate } from "./dates";
import type { ProtectedClient } from "./types";

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(ltd|limited|plc|inc|llc|group|holdings|technologies|technology|labs?)\b/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

/**
 * A protected client is off limits until 12 months after its last fee.
 * Returns the date it becomes contactable again, or null if it is not protected today.
 */
export function protectedUntil(companyName: string, clients: ProtectedClient[], runDate: Date): string | null {
  const key = normalizeName(companyName);
  for (const c of clients) {
    if (normalizeName(c.name) !== key) continue;
    const fee = parseDate(c.lastFeeDate);
    if (!fee) continue;
    const until = addMonths(fee, RULES.protectedMonths);
    if (runDate < until) return isoDate(until);
  }
  return null;
}
