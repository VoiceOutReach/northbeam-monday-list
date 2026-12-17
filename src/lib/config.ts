// Every rule from the launch brief and the call notes lives here, in one place.
// Where the two documents differ, the call notes win (they are more recent).

export const RULES = {
  // Pilot term: Thu 3 Dec 2026 to Wed 3 Mar 2027.
  termStart: "2026-12-03",

  // Geography: UK first (London and Manchester). US only New York and Boston, and only from week 3.
  ukCities: ["london", "manchester"],
  usCities: ["new york", "boston"],
  usFromWeek: 3,

  // ICP from the intake form, tightened by the call notes ("nothing under 30 staff").
  headcountMin: 30,
  headcountMax: 500,
  stages: ["A", "B", "C"],
  industries: ["fintech", "healthtech", "b2b_saas"],

  // Contacts: Head of Data or VP Engineering; CTO at companies under 100 staff. Never the talent team.
  ctoUnderHeadcount: 100,

  // Protected clients: off limits for 12 months after the last fee.
  protectedMonths: 12,

  // Signals.
  freshDays: 30, // Part A: signals older than 30 days do not count.
  repostGapDays: 21, // the same role posted again 21 or more days apart
  volumeMinRoles: 4, // 4 or more roles in one function within 30 days

  // Output.
  topN: 20,
  linkedinNoteMaxChars: 300,
} as const;

export type Industry = "fintech" | "healthtech" | "b2b_saas" | "other";
export type Stage = "seed" | "A" | "B" | "C" | "D+" | "public" | "unknown";
export type ListName = "open_role" | "other_signal" | "no_signal";

export const LIST_LABEL: Record<ListName, string> = {
  open_role: "Open role",
  other_signal: "Other signal",
  no_signal: "No signal",
};

export function env(name: string, fallback?: string): string {
  const v = process.env[name];
  if (v === undefined || v === "") {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing environment variable ${name}`);
  }
  return v;
}
