import { RULES } from "./config";
import { normalizeName } from "./protected";
import type { Company, Contact, CuratedContact, Signal } from "./types";

const TALENT_TEAM = /\b(talent|recruit(ing|er|ment)?|people (team|partner|ops)|human resources|hr\b|head of people|chief people)/i;

/** Hiring-manager titles an ad can name, most specific first, with how to recognise the same role in a title on file. */
const HINT_TITLES: Array<[RegExp, string, RegExp]> = [
  [/\bhead of (machine learning|ml|ai)\b/i, "Head of ML", /\bhead of (machine learning|ml|ai)\b/i],
  [/\bhead of data\b/i, "Head of Data", /\bhead of data\b/i],
  [/\b(vp|vice president),? (of )?engineering\b/i, "VP Engineering", /\b(vp|vice president)\b.*\bengineering\b/i],
  [/\b(cto|chief technology officer)\b/i, "CTO", /\bcto\b|chief technology/i],
  [/\bdirector of (machine learning|ml|ai)\b/i, "Director of ML", /\bdirector\b.*\b(machine learning|ml|ai)\b/i],
  [/\bdirector of data\b/i, "Director of Data", /\bdirector\b.*\bdata\b/i],
  [/\bdirector of engineering\b/i, "Director of Engineering", /\bdirector\b.*\bengineering\b/i],
  [/\bhead of engineering\b/i, "Head of Engineering", /\bhead of engineering\b/i],
  [/\bmanager of (the )?(machine learning|ml)\b[\w ]{0,30}?\bteam\b|\b(mlops|ml ops|machine learning operations) manager\b/i, "ML Operations manager", /\b(mlops|ml ops|machine learning operations)\b/i],
  [/\bdata engineering manager\b|\bmanager of (the )?data engineering\b/i, "Data Engineering Manager", /\bdata engineering\b/i],
  [/\b(ml|machine learning|ai)( team| engineering)? (lead|leader|manager)\b/i, "ML lead", /\b(ml|machine learning|ai)\b.*\b(lead|leader|head|manager)\b|\bhead of (ml|machine learning|ai)\b/i],
  [/\b(gm|general manager)\b/i, "General Manager", /\b(gm|general manager)\b/i],
  [/\bengineering manager\b/i, "Engineering Manager", /\bengineering manager\b/i],
];

/**
 * Who the ad says hires for this role, as a title. Looks first at what follows "reports to", then at what comes
 * just before "hiring manager" ("our ML Leader, hiring manager for this role"), then at the whole sentence.
 * Never a talent or HR title: the call notes say the talent team blocks agencies.
 */
export function titleFromHint(hint: string | null | undefined): string | null {
  if (!hint) return null;
  const after = hint.match(/\breport(?:s|ed|ing)?\s+(?:in)?to\b(.*)$/i)?.[1];
  const before = hint.match(/^(.*?)\bhiring manager\b/i)?.[1]?.slice(-80);
  for (const part of [after, before, hint]) {
    if (!part || TALENT_TEAM.test(part)) continue;
    for (const [re, title] of HINT_TITLES) if (re.test(part)) return title;
  }
  return null;
}

function sameRole(titleOnFile: string, hintTitle: string): boolean {
  const row = HINT_TITLES.find(([, t]) => t === hintTitle);
  return row ? row[2].test(titleOnFile) : false;
}

const isCto = (title: string) => /\bcto\b|chief technology/i.test(title);

/**
 * Pick the hiring manager to contact, following the call notes and the intake form: hiring managers only,
 * never the talent team; Head of Data or VP Engineering, and the CTO only at companies under 100 staff.
 * Names on file go through the same rules as everything else, so a stale or wrong pick cannot reach a card.
 */
export function pickContact(company: Company, lead: Signal | null, curated: CuratedContact[]): { contact: Contact; checkFirst: string[] } {
  const checkFirst: string[] = [];
  const known = curated.find((c) => normalizeName(c.company) === normalizeName(company.name) && !TALENT_TEAM.test(c.title));
  const hintTitle = titleFromHint(lead?.posting?.managerHint);
  const size = company.headcount;
  const small = size !== null && size < RULES.ctoUnderHeadcount;
  const fallback = known ? ` ${known.name} (${known.title}) is on file as a fallback.` : "";

  // 1. The ad names who hires for this role: that person, unless the name on file is that person.
  if (hintTitle) {
    if (known && sameRole(known.title, hintTitle)) {
      return { contact: { name: known.name, title: known.title, reason: "The job ad names this role as the hiring manager.", source: known.source }, checkFirst };
    }
    checkFirst.push(`The ad names the ${hintTitle} as the hiring manager, and the name is not public: find them before sending.${fallback}`);
    return { contact: { name: null, title: hintTitle, reason: "The job ad names this person as the hiring manager.", source: lead?.sourceUrl ?? null }, checkFirst };
  }

  // 2. A name on file, if it passes the rule. A CTO at 100 staff or more does not.
  if (known && !(isCto(known.title) && !small && size !== null)) {
    if (isCto(known.title) && size === null) checkFirst.push("Headcount unknown: confirm the CTO is the right contact.");
    const reason = isCto(known.title) && small ? `Under ${RULES.ctoUnderHeadcount} staff, so the CTO owns ML hiring.` : (known.note ?? "Leads the team that owns this hire.");
    return { contact: { name: known.name, title: known.title, reason, source: known.source }, checkFirst };
  }

  // 3. The intake form's rule, with no public name.
  if (size === null) checkFirst.push("Headcount unknown: confirm the right decision maker.");
  const title = small ? "CTO" : "Head of Data or VP Engineering";
  const reason = small ? `Under ${RULES.ctoUnderHeadcount} staff, so the CTO owns ML hiring.` : "The decision maker for ML hires at this size, per the intake form.";
  if (known) checkFirst.push(`At about ${size} staff the rule is the Head of Data or VP Engineering, not the CTO: find them before sending.${fallback}`);
  else checkFirst.push(`Name not found in public sources: find the ${title} before sending.`);
  return { contact: { name: null, title, reason, source: null }, checkFirst };
}
