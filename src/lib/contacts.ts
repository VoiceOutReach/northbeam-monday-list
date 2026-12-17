import { RULES } from "./config";
import { normalizeName } from "./protected";
import type { Company, Contact, CuratedContact, Signal } from "./types";

const TALENT_TEAM = /\b(talent|recruit(ing|er|ment)?|people (team|partner|ops)|human resources|hr\b|head of people|chief people)/i;

const HINT_TITLES: Array<[RegExp, string]> = [
  [/\bhead of (machine learning|ml|ai)\b/i, "Head of ML"],
  [/\bhead of data\b/i, "Head of Data"],
  [/\b(vp|vice president),? (of )?engineering\b/i, "VP Engineering"],
  [/\b(cto|chief technology officer)\b/i, "CTO"],
  [/\bdirector of (engineering|machine learning|ml|ai|data)\b/i, "Director of Engineering"],
  [/\bhead of engineering\b/i, "Head of Engineering"],
  [/\b(ml|machine learning|engineering) (lead|manager)\b/i, "ML Engineering Manager"],
  [/\b(gm|general manager)\b/i, "General Manager"],
];

/** Who the ad says the role reports to, as a title. Never a talent or HR title. */
export function titleFromHint(hint: string | null | undefined): string | null {
  if (!hint || TALENT_TEAM.test(hint)) return null;
  for (const [re, title] of HINT_TITLES) if (re.test(hint)) return title;
  return null;
}

/**
 * Pick the hiring manager to contact, following the call notes:
 * hiring managers only, never the talent team; Head of Data or VP Engineering, CTO under 100 staff.
 */
export function pickContact(company: Company, lead: Signal | null, curated: CuratedContact[]): { contact: Contact; checkFirst: string[] } {
  const checkFirst: string[] = [];
  const known = curated.find((c) => normalizeName(c.company) === normalizeName(company.name) && !TALENT_TEAM.test(c.title));
  const hintTitle = titleFromHint(lead?.posting?.managerHint);
  const small = company.headcount !== null && company.headcount < RULES.ctoUnderHeadcount;

  if (known) {
    let reason = known.note ?? "Leads the team that owns this hire.";
    if (/\bcto\b|chief technology/i.test(known.title) && small) reason = `Under ${RULES.ctoUnderHeadcount} staff, so the CTO owns ML hiring.`;
    if (hintTitle && known.title.toLowerCase().includes(hintTitle.toLowerCase())) reason = "The job ad names this role as the hiring manager.";
    return { contact: { name: known.name, title: known.title, reason, source: known.source }, checkFirst };
  }

  if (hintTitle) {
    checkFirst.push(`Name not public: find the ${hintTitle} before sending.`);
    return { contact: { name: null, title: hintTitle, reason: "The job ad says the role reports to this person.", source: lead?.sourceUrl ?? null }, checkFirst };
  }

  if (company.headcount === null) checkFirst.push("Headcount unknown: confirm the right decision maker.");
  const title = small ? "CTO" : "Head of Data or VP Engineering";
  const reason = small ? `Under ${RULES.ctoUnderHeadcount} staff, so the CTO owns ML hiring.` : "The decision maker for ML hires at this size, per the intake form.";
  checkFirst.push(`Name not found in public sources: find the ${title} before sending.`);
  return { contact: { name: null, title, reason, source: null }, checkFirst };
}
