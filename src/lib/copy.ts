import { RULES } from "./config";
import { dayMonth, monthName, parseDate } from "./dates";
import { places } from "./geo";
import { leadSignal } from "./signals";
import type { Company, Contact, Signal } from "./types";

/**
 * What Alex says about himself, and nothing more. Every claim comes from the launch brief: Northbeam places
 * senior ML and data engineers, on a contingent fee. No sectors, cities or numbers he has not given us.
 */
const PITCH = "I place senior ML and data engineers.";
const TERMS = "I place senior ML and data engineers, on a contingent fee.";

/** Strip a trailing location from a job title for use inside a sentence. */
function roleName(title: string): string {
  return title
    .replace(/\s+[-–—|]\s+(london|manchester|new york|nyc|boston|uk|united kingdom|remote|hybrid)\b.*$/i, "")
    .replace(/\s*\((london|remote|hybrid|uk)[^)]*\)/i, "")
    .trim();
}

/** A role as a person would say it: "Senior Staff ML Engineer, Pricing", not "Senior Staff Machine Learning Engineer - Pricing". */
export function shortRole(title: string): string {
  return roleName(title)
    .replace(/\bmachine learning\b/gi, "ML")
    .replace(/\s+[-–—|]\s+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** "a" or "an" for a job title, including acronyms read as letters ("an ML Engineer"). */
export function article(phrase: string): "a" | "an" {
  const w = phrase.trim().split(/\s+/)[0] ?? "";
  if (/^[A-Z]{2,}\b/.test(w)) return /^[AEFHILMNORSX]/.test(w) ? "an" : "a";
  return /^[aeio]/i.test(w) ? "an" : "a";
}

/** "Tem's", "Relation Therapeutics'". */
function poss(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}

/** Where one role is, from the board's own location only (never the company's city), so a message can't move a role. */
function whereIs(location: string | null | undefined): { city: string } | { remote: "uk" | "anywhere" } | null {
  const ps = places(location);
  if (ps.includes("london")) return { city: "London" };
  if (ps.includes("manchester")) return { city: "Manchester" };
  if (ps.includes("new_york")) return { city: "New York" };
  if (ps.includes("boston")) return { city: "Boston" };
  if (ps.includes("uk_remote")) return { remote: "uk" };
  if (ps.includes("remote")) return { remote: "anywhere" };
  return null;
}

/** " in London", " in the UK" (remote) or "" for a sentence ending, from one role's own location. */
function inPlace(location: string | null | undefined): string {
  const w = whereIs(location);
  if (!w) return "";
  return "city" in w ? ` in ${w.city}` : w.remote === "uk" ? " in the UK" : "";
}

const LEVELS = /^(senior staff|senior|staff|principal|lead|sr\.?)\s+/i;
const LEVEL_ORDER = ["principal", "senior staff", "staff", "lead", "senior", "sr", "sr."];

/** Several open roles that are one job at different levels ("Staff and Senior Applied AI Engineer roles (Agent Platform)"), or null. */
function sameJobAtLevels(roles: string[]): string | null {
  if (roles.length < 2) return null;
  const split = roles.map((r) => {
    const m = r.match(LEVELS);
    return { level: m ? m[1] : "", base: m ? r.slice(m[0].length) : r };
  });
  if (!split.every((x) => x.level && x.base.toLowerCase() === split[0].base.toLowerCase())) return null;
  const levels = [...new Set(split.map((x) => x.level))].sort((a, b) => LEVEL_ORDER.indexOf(a.toLowerCase()) - LEVEL_ORDER.indexOf(b.toLowerCase()));
  const joined = levels.length === 2 ? levels.join(" and ") : `${levels.slice(0, -1).join(", ")} and ${levels.at(-1)}`;
  const [core, ...team] = split[0].base.split(", ");
  return `${joined[0].toUpperCase()}${joined.slice(1)} ${core} roles${team.length ? ` (${team.join(", ")})` : ""}`;
}

/** "ML engineering roles", "ML and data engineering roles", or "data engineering roles". */
function kindOf(signals: Signal[]): string {
  const ml = signals.some((s) => s.fn === "ml");
  const data = signals.some((s) => s.fn === "data");
  return ml && data ? "ML and data engineering roles" : data ? "data engineering roles" : "ML engineering roles";
}

interface Fact {
  /** Step 1: what happened, dated. */
  now: string;
  /** Step 2, two days after the connection: the same fact, put as how long it has been open. */
  since: string;
}

/**
 * The one specific fact a message opens on, taken from the signal the card leads with. Every role is named
 * as the board names it, in the place the board gives it.
 */
function factFor(company: Company, signals: Signal[]): Fact {
  const lead = leadSignal(signals);
  const open = signals.filter((s) => s.type === "open_role");
  const on = (iso: string) => `on ${dayMonth(parseDate(iso)!)}`;
  const co = company.name;

  if (lead?.type === "repost" && lead.posting) {
    const back = parseDate(lead.signalDate)!;
    const firstUp = parseDate(lead.since ?? lead.posting.firstPostedAt ?? lead.posting.firstSeen);
    const role = shortRole(lead.posting.title);
    const where = inPlace(lead.posting.location);
    return {
      now: `${co} put the ${role} role${where} back up ${on(lead.signalDate)}${firstUp ? `, after first posting it in ${monthName(firstUp, back)}` : ""}.`,
      since: firstUp ? `${poss(co)} ${role} role${where} first went up in ${monthName(firstUp, back)} and is open again.` : `${poss(co)} ${role} role${where} is open again.`,
    };
  }

  if (lead?.type === "open_role" && lead.posting && open.length > 1) {
    const roles = open.map((s) => shortRole(s.posting!.title));
    const wheres = new Set(open.map((s) => inPlace(s.posting?.location)));
    const where = wheres.size === 1 ? [...wheres][0] : "";
    const newest = open.map((s) => s.signalDate).sort().at(-1)!;
    const earliest = open.map((s) => s.signalDate).sort()[0];
    const same = sameJobAtLevels(roles);
    if (same) {
      const when = newest === earliest ? on(newest) : `between ${dayMonth(parseDate(earliest)!)} and ${dayMonth(parseDate(newest)!)}`;
      return { now: `${co} posted ${same}${where} ${when}.`, since: `${poss(co)} ${same}${where} have been open since ${dayMonth(parseDate(earliest)!)}.` };
    }
    const role = shortRole(lead.posting.title);
    return {
      now: `${co} has ${open.length} ${kindOf(open)} open${where}, and the ${role} role went up ${on(lead.signalDate)}.`,
      since: `${co} has had ${open.length} ${kindOf(open)} open${where} since ${dayMonth(parseDate(earliest)!)}.`,
    };
  }

  if (lead?.type === "open_role" && lead.posting) {
    const role = shortRole(lead.posting.title);
    const w = whereIs(lead.posting.location);
    const now =
      w && "city" in w
        ? `${co} posted ${article(role)} ${role} role in ${w.city} ${on(lead.signalDate)}.`
        : w
          ? `${co} posted a remote ${role} role${w.remote === "uk" ? " in the UK" : ""} ${on(lead.signalDate)}.`
          : `${co} posted ${article(role)} ${role} role ${on(lead.signalDate)}.`;
    const remote = w && !("city" in w) ? "remote " : "";
    return { now, since: `${poss(co)} ${remote}${role} role${inPlace(lead.posting.location)} has been open since ${dayMonth(parseDate(lead.signalDate)!)}.` };
  }

  if (lead?.type === "volume" && lead.count && lead.since) {
    const kind = `${lead.label ?? "ML engineering"} roles`;
    const where = inPlace(lead.posting?.location);
    return {
      now: `${co} has posted ${lead.count} ${kind}${where} since ${dayMonth(parseDate(lead.since)!)}.`,
      since: `${co} has posted ${lead.count} ${kind}${where} since ${dayMonth(parseDate(lead.since)!)}.`,
    };
  }

  return { now: `${co} is hiring.`, since: `${co} is hiring.` };
}

/**
 * Step 1, a LinkedIn connection note, Alex's preferred first touch. Part A rules: open on one specific fact,
 * no compliments, no banned openers, no lists, campaigns or sequences, no promises, no invented track record,
 * sentence case, British English, short sentences, sign off "Alex", 300 characters at most.
 */
export function draftMessage(company: Company, contact: Contact | null, signals: Signal[]): string {
  const first = contact?.name ? contact.name.split(/\s+/)[0] : null;
  const hi = first ? `${first}, ` : "";
  const { now } = factFor(company, signals);
  // Step 1 is a connection request, so it asks to connect. The ask for a call waits for step 2.
  const close = "Open to connecting? Alex";
  let msg = `${hi}${now} ${PITCH} ${close}`;
  if (msg.length > RULES.linkedinNoteMaxChars) msg = `${hi}${now} ${close}`;
  return msg;
}

export { lintMessage } from "./lint";

/**
 * Step 2: the message Alex sends two days after the connection is accepted (call notes: "a LinkedIn
 * connection request, then a message two days after acceptance"). It opens on a fact again, says what he does
 * and how he charges, and makes the one ask. No fee figures and no promises.
 */
export function draftFollowUp(company: Company, contact: Contact | null, signals: Signal[]): string {
  const first = contact?.name ? contact.name.split(/\s+/)[0] : null;
  const { since } = factFor(company, signals);
  return `${first ? `${first}, ` : ""}${since} ${TERMS} Would 15 minutes this week be useful? Alex`;
}
