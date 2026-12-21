import { RULES, type ListName } from "./config";
import { daysBetween, parseDate, shortDate } from "./dates";
import { places, allowedPlaces } from "./geo";
import { pickContact } from "./contacts";
import { draftFollowUp, draftMessage } from "./copy";
import { protectedUntil } from "./protected";
import { detectSignals, effectivePlaceable, isPlaceable, leadSignal } from "./signals";
import type { Assessment, Company, CuratedContact, Posting, ProtectedClient, Signal } from "./types";

const INDUSTRY_LABEL: Record<string, string> = { fintech: "fintech", healthtech: "healthtech", b2b_saas: "B2B SaaS", other: "other" };

/** Does the company fit the ICP? Unknown values do not disqualify, they raise a "check first". */
export function icp(company: Company, week: number): { fit: boolean; notes: string[]; checks: string[] } {
  const notes: string[] = [];
  const checks: string[] = [];
  if (!(RULES.industries as readonly string[]).includes(company.industry)) notes.push(`industry is ${company.industry}`);
  if (company.stage === "unknown") checks.push("Funding stage unknown: confirm Series A to C.");
  else if (!(RULES.stages as readonly string[]).includes(company.stage)) notes.push(company.stage === "seed" ? "seed stage" : `stage ${company.stage}`);
  if (company.headcount === null) checks.push("Headcount unknown: confirm 30 to 500 staff.");
  else if (company.headcount < RULES.headcountMin) notes.push(`under ${RULES.headcountMin} staff`);
  else if (company.headcount > RULES.headcountMax) notes.push(`over ${RULES.headcountMax} staff`);
  const allowed = allowedPlaces(week);
  const hq = places(company.hqCity);
  if (!hq.some((p) => allowed.has(p))) {
    const usLater = hq.some((p) => p === "new_york" || p === "boston");
    notes.push(usLater ? `US from week ${RULES.usFromWeek} only` : `based in ${company.hqCity ?? "unknown city"}`);
  }
  return { fit: notes.length === 0, notes, checks };
}

function listFor(signals: Signal[]): ListName {
  if (signals.some((s) => s.type === "open_role")) return "open_role";
  if (signals.some((s) => s.type === "repost" || s.type === "volume")) return "other_signal";
  return "no_signal";
}

/** Score for ordering the top 20, with a one-line reason a recruiter would follow. */
export function score(company: Company, signals: Signal[], runDate: Date, namedContact: boolean, checks: number): { score: number; reason: string } {
  let s = 0;
  const parts: string[] = [];
  const open = signals.filter((x) => x.type === "open_role").sort((a, b) => b.signalDate.localeCompare(a.signalDate));
  if (open.length) {
    const age = daysBetween(parseDate(open[0].signalDate)!, runDate);
    s += 50 + Math.max(0, RULES.freshDays - age);
    s += Math.min(10, (open.length - 1) * 5);
    parts.push(open.length > 1 ? `${open.length} ML or data roles open, newest ${shortDate(open[0].signalDate)}` : `${open[0].posting?.title ?? "ML role"} posted ${shortDate(open[0].signalDate)}`);
  }
  const repost = signals.find((x) => x.type === "repost");
  if (repost) {
    s += 12;
    parts.push("reposted, so not filled the first time");
  }
  const vol = signals.filter((x) => x.type === "volume");
  s += vol.length * 10;
  if (vol.length) parts.push(vol.map((v) => v.detail).join("; "));
  // UK first (call notes): rank by where the role itself is, so a UK role always sits above a US one.
  const lead = [...open, ...signals.filter((x) => x.type !== "open_role")][0];
  const where = places(lead?.posting?.location ?? company.hqCity);
  if (where.some((p) => p === "london" || p === "manchester" || p === "uk_remote")) s += 25;
  s += { A: 3, B: 4, C: 2 }[company.stage as "A" | "B" | "C"] ?? 0;
  if (company.industry === "fintech" || company.industry === "healthtech") s += 4;
  if (namedContact) s += 3;
  s -= checks * 3;
  const fit = [company.hqCity, INDUSTRY_LABEL[company.industry], company.stage !== "unknown" ? `Series ${company.stage}` : null, company.headcount ? `~${company.headcount} staff` : null].filter(Boolean).join(", ");
  return { score: s, reason: `${parts.join("; ")}. ${fit}.` };
}

/** Everything the list needs for one company: list, signals, ICP fit, protection, score, contact, message. */
export function assessCompany(
  company: Company,
  postings: Posting[],
  ctx: { runDate: Date; week: number; protectedClients: ProtectedClient[]; contacts: CuratedContact[] },
): Assessment {
  const signals = detectSignals(company, postings, ctx.runDate, ctx.week);
  const list = listFor(signals);
  const fit = icp(company, ctx.week);
  const until = protectedUntil(company.name, ctx.protectedClients, ctx.runDate);
  const lead = leadSignal(signals);

  // An ad that turns agencies away holds the whole company out: it hires through its own team.
  // Quote the refusal from an ML or data role's own ad when there is one; any open ad's refusal still counts.
  const refusal = postings.filter((p) => p.status === "open" && p.noAgency).sort((a, b) => Number(isPlaceable(b)) - Number(isPlaceable(a)))[0];
  const notes = refusal ? [...fit.notes, `job ad says no agencies ("${refusal.noAgency!.slice(0, 120)}", ${refusal.title})`] : fit.notes;
  const fits = fit.fit && !refusal;

  const base: Assessment = { company, list, icpFit: fits, icpNotes: notes, protectedUntil: until, signals, lead, score: 0, scoreReason: "", checkFirst: [...fit.checks], contact: null, message: null, followUp: null };
  if (until || !fits || list === "no_signal") return base;

  const { contact, checkFirst } = pickContact(company, lead, ctx.contacts);
  base.contact = contact;
  base.checkFirst.push(...checkFirst);
  // A data role only counts because an ML role is also open: say so, a human should confirm the fit.
  if (lead?.posting?.function === "data" && effectivePlaceable(postings).every((p) => p.function === "data")) base.checkFirst.push("Data role counts only because an ML role is also open: confirm.");
  if (lead?.posting && !lead.posting.postedAt) base.checkFirst.push("The board gives no post date for this role.");
  const sc = score(company, signals, ctx.runDate, !!contact.name, base.checkFirst.length);
  base.score = sc.score;
  base.scoreReason = sc.reason;
  base.message = draftMessage(company, contact, signals);
  base.followUp = draftFollowUp(company, contact, signals);
  return base;
}

/** Top N contactable companies: open roles first, then other signals, each by score. */
export function topN(assessments: Assessment[], n: number = RULES.topN): Assessment[] {
  const order: Record<ListName, number> = { open_role: 0, other_signal: 1, no_signal: 2 };
  return assessments
    .filter((a) => a.icpFit && !a.protectedUntil && a.list !== "no_signal" && a.message)
    .sort((a, b) => order[a.list] - order[b.list] || b.score - a.score)
    .slice(0, n);
}
