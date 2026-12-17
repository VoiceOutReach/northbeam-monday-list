import { RULES } from "./config";
import { dayMonth, monthName, parseDate } from "./dates";
import { placeLabel } from "./geo";
import { FN_LABEL } from "./signals";
import type { Company, Contact, Signal } from "./types";

const SEGMENT: Record<string, string> = { fintech: "fintech", healthtech: "healthtech", b2b_saas: "B2B software" };

/** Strip a trailing location from a job title for use inside a sentence. */
function roleName(title: string): string {
  return title.replace(/\s+[-–—|]\s+(london|manchester|new york|nyc|boston|uk|united kingdom|remote|hybrid)\b.*$/i, "").replace(/\s*\((london|remote|hybrid|uk)[^)]*\)/i, "").trim();
}

/** "a" or "an" for a job title, including acronyms read as letters ("an ML Engineer"). */
export function article(phrase: string): "a" | "an" {
  const w = phrase.trim().split(/\s+/)[0] ?? "";
  if (/^[A-Z]{2,}\b/.test(w)) return /^[AEFHILMNORSX]/.test(w) ? "an" : "a";
  return /^[aeio]/i.test(w) ? "an" : "a";
}

/**
 * First message as Alex: a LinkedIn connection note, his preferred first touch.
 * Rules (Part A): open on one specific fact, no compliments, no banned openers, no lists, campaigns or
 * sequences, no promises, sentence case, British English, short sentences, sign off "Alex".
 */
export function draftMessage(company: Company, contact: Contact | null, signals: Signal[]): string {
  const first = contact?.name ? contact.name.split(/\s+/)[0] : null;
  const openRoles = signals.filter((s) => s.type === "open_role").sort((a, b) => b.signalDate.localeCompare(a.signalDate));
  const repost = signals.find((s) => s.type === "repost");
  const volume = signals.filter((s) => s.type === "volume").sort((a, b) => (b.count ?? 0) - (a.count ?? 0))[0];
  const lead = repost ?? openRoles[0] ?? volume;
  const place = placeLabel(lead?.posting?.location, company.hqCity);
  const segment = SEGMENT[company.industry] ?? "tech";

  let fact = `${company.name} is hiring in ${place}.`;
  if (repost?.posting) {
    const d = parseDate(repost.signalDate)!;
    const firstDate = parseDate(repost.posting.firstPostedAt ?? repost.posting.firstSeen);
    fact = `${company.name} put the ${roleName(repost.posting.title)} role back up on ${dayMonth(d)}${firstDate ? `, after first posting it in ${monthName(firstDate, d)}` : ""}.`;
  } else if (openRoles.length > 1) {
    fact = `${company.name} has ${openRoles.length} ML roles open in ${place}, and the ${roleName(openRoles[0].posting!.title)} role went up on ${dayMonth(parseDate(openRoles[0].signalDate)!)}.`;
  } else if (openRoles.length === 1) {
    const role = roleName(openRoles[0].posting!.title);
    fact = `${company.name} posted ${article(role)} ${role} role in ${place} on ${dayMonth(parseDate(openRoles[0].signalDate)!)}.`;
  } else if (volume?.count && volume.since && volume.fn) {
    fact = `${company.name} has posted ${volume.count} ${FN_LABEL[volume.fn]} roles since ${dayMonth(parseDate(volume.since)!)}.`;
  }

  const pitch = `I place senior ML engineers with ${segment} teams in ${place}.`;
  const close = "Worth a short chat? Alex";
  let msg = `${first ? `${first}, ` : ""}${fact} ${pitch} ${close}`;
  if (msg.length > RULES.linkedinNoteMaxChars) msg = `${first ? `${first}, ` : ""}${fact} ${close}`;
  return msg;
}

export { lintMessage } from "./lint";
