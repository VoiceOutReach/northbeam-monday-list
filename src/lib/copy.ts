import { RULES } from "./config";
import { dayMonth, monthName, parseDate } from "./dates";
import { placeLabel, places } from "./geo";
import { FN_LABEL, leadSignal } from "./signals";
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
/** "Tem's", "Relation Therapeutics'". */
function poss(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}

type Where = { city: string } | { remote: "uk" | "anywhere" } | null;

/** Where one role is, from the board's own location only (never the company's city), so a message can't move a role. */
function whereIs(location: string | null | undefined): Where {
  const ps = places(location);
  if (ps.includes("london")) return { city: "London" };
  if (ps.includes("manchester")) return { city: "Manchester" };
  if (ps.includes("new_york")) return { city: "New York" };
  if (ps.includes("boston")) return { city: "Boston" };
  if (ps.includes("uk_remote")) return { remote: "uk" };
  if (ps.includes("remote")) return { remote: "anywhere" };
  return null;
}

/** "2 ML roles", "2 data roles" or "2 ML and 1 data role": a data role is never called an ML role. */
function roleCount(signals: Signal[]): string {
  const ml = signals.filter((s) => s.fn === "ml").length;
  const data = signals.length - ml;
  if (data === 0) return `${ml} ML roles`;
  if (ml === 0) return `${data} data roles`;
  return `${ml} ML and ${data} data ${data === 1 ? "role" : "roles"}`;
}

export function draftMessage(company: Company, contact: Contact | null, signals: Signal[]): string {
  const first = contact?.name ? contact.name.split(/\s+/)[0] : null;
  const lead = leadSignal(signals);
  const openRoles = signals.filter((s) => s.type === "open_role");
  const segment = SEGMENT[company.industry] ?? "tech";
  const market = placeLabel(null, company.hqCity);
  const on = (iso: string) => `on ${dayMonth(parseDate(iso)!)}`;

  let fact = `${company.name} is hiring in ${market}.`;
  if (lead?.type === "repost" && lead.posting) {
    const back = parseDate(lead.signalDate)!;
    const firstUp = parseDate(lead.since ?? lead.posting.firstPostedAt ?? lead.posting.firstSeen);
    fact = `${company.name} put the ${roleName(lead.posting.title)} role back up ${on(lead.signalDate)}${firstUp ? `, after first posting it in ${monthName(firstUp, back)}` : ""}.`;
  } else if (lead?.type === "open_role" && lead.posting && openRoles.length > 1) {
    const cities = new Set(openRoles.map((s) => { const w = whereIs(s.posting?.location); return w && "city" in w ? w.city : "elsewhere"; }));
    const where = cities.size === 1 && !cities.has("elsewhere") ? ` in ${[...cities][0]}` : "";
    fact = `${company.name} has ${roleCount(openRoles)} open${where}, and the ${roleName(lead.posting.title)} role went up ${on(lead.signalDate)}.`;
  } else if (lead?.type === "open_role" && lead.posting) {
    const role = roleName(lead.posting.title);
    const w = whereIs(lead.posting.location);
    if (w && "city" in w) fact = `${company.name} posted ${article(role)} ${role} role in ${w.city} ${on(lead.signalDate)}.`;
    else if (w) fact = `${company.name} posted a remote ${role} role${w.remote === "uk" ? " in the UK" : ""} ${on(lead.signalDate)}.`;
    else fact = `${company.name} posted ${article(role)} ${role} role ${on(lead.signalDate)}.`;
  } else if (lead?.type === "volume" && lead.count && lead.since && lead.fn) {
    fact = `${company.name} has posted ${lead.count} ${FN_LABEL[lead.fn]} roles since ${dayMonth(parseDate(lead.since)!)}.`;
  }

  const pitch = `I place senior ML engineers with ${segment} teams in ${market}.`;
  // Step 1 is a connection request, so it asks to connect. The ask for a call waits for step 2.
  const close = "Open to connecting? Alex";
  let msg = `${first ? `${first}, ` : ""}${fact} ${pitch} ${close}`;
  if (msg.length > RULES.linkedinNoteMaxChars) msg = `${first ? `${first}, ` : ""}${fact} ${close}`;
  return msg;
}

export { lintMessage } from "./lint";

/**
 * Step 2: the message Alex sends two days after the connection is accepted (his call notes: "a LinkedIn
 * connection request, then a message two days after acceptance"). It opens on a fact again, says what he
 * does and how he charges, and makes the one ask. No fee figures and no promises.
 */
export function draftFollowUp(company: Company, contact: Contact | null, signals: Signal[]): string {
  const first = contact?.name ? contact.name.split(/\s+/)[0] : null;
  const lead = leadSignal(signals);
  const openRoles = signals.filter((s) => s.type === "open_role");
  const market = placeLabel(null, company.hqCity);
  const day = (iso: string) => dayMonth(parseDate(iso)!);

  let fact = `${company.name} is hiring in ${market}.`;
  let offer = `I work only on senior and staff ML hires in ${market}, on a contingent fee.`;
  if (lead?.type === "repost" && lead.posting) {
    const firstUp = parseDate(lead.since ?? lead.posting.firstPostedAt ?? lead.posting.firstSeen);
    const role = roleName(lead.posting.title);
    fact = firstUp ? `${poss(company.name)} ${role} role first went up in ${monthName(firstUp, parseDate(lead.signalDate)!)} and is open again.` : `${poss(company.name)} ${role} role is open again.`;
  } else if (lead?.type === "open_role" && lead.posting && openRoles.length > 1) {
    const earliest = openRoles.map((s) => s.signalDate).sort()[0];
    fact = `${company.name} has had ${roleCount(openRoles)} open since ${day(earliest)}.`;
  } else if (lead?.type === "open_role" && lead.posting) {
    fact = `${poss(company.name)} ${roleName(lead.posting.title)} role has been open since ${day(lead.signalDate)}.`;
  } else if (lead?.type === "volume" && lead.count && lead.since && lead.fn) {
    fact = `${company.name} has posted ${lead.count} ${FN_LABEL[lead.fn]} roles since ${day(lead.since)}.`;
    if (lead.fn !== "ml") offer = `If a senior ML hire is next, that is all I work on in ${market}, on a contingent fee.`;
  }
  return `${first ? `${first}, ` : ""}${fact} ${offer} Would 15 minutes this week be useful? Alex`;
}
