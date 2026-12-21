import { RULES } from "./config";
import { dayMonth, daysBetween, isoDate, parseDate } from "./dates";
import { places, roleInScope, type Place } from "./geo";
import { placeableByCode, roleTypeOk, type Fn } from "./classify";
import type { Company, Posting, Signal } from "./types";

export const FN_LABEL: Record<Fn, string> = { ml: "ML", data: "data", software: "engineering", other: "other" };

const UK: Place[] = ["london", "manchester", "uk_remote"];

/** A stored model answer, re-checked against today's code rules (role type, level, "Member of Technical Staff"). */
export function isPlaceable(p: Posting): boolean {
  return placeableByCode({ title: p.title, function: p.function, level: p.level, placeable: p.placeable });
}

/**
 * Placeable roles after the company-level rule from the call notes:
 * a Data Engineer role counts only when the same company also has an ML role open.
 */
export function effectivePlaceable(postings: Posting[]): Posting[] {
  const open = postings.filter((p) => p.status === "open");
  const hasOpenMl = open.some((p) => p.function === "ml" && roleTypeOk(p.title, "ml"));
  return open.filter((p) => isPlaceable(p) && (p.function === "ml" || (p.function === "data" && hasOpenMl)));
}

/**
 * The signal a card and its message lead with, so the two always agree: a repost first, then the newest
 * ML role, then the newest data role, then volume.
 */
export function leadSignal(signals: Signal[]): Signal | null {
  const repost = signals.find((s) => s.type === "repost");
  if (repost) return repost;
  const fnRank = (fn?: Fn) => (fn === "ml" ? 0 : fn === "data" ? 1 : 2);
  const open = signals
    .filter((s) => s.type === "open_role")
    .sort((a, b) => fnRank(a.fn) - fnRank(b.fn) || b.signalDate.localeCompare(a.signalDate));
  if (open[0]) return open[0];
  const volume = signals.filter((s) => s.type === "volume").sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  return volume[0] ?? null;
}

function fresh(date: string | null, runDate: Date): boolean {
  const d = parseDate(date);
  if (!d) return false;
  const age = daysBetween(d, runDate);
  return age >= 0 && age <= RULES.freshDays;
}

/** UK copies first (the call notes put the UK first), then the newest. */
function ukFirstNewest(a: Posting, b: Posting): number {
  const uk = (p: Posting) => (places(p.location).some((x) => UK.includes(x)) ? 0 : 1);
  return uk(a) - uk(b) || (b.postedAt ?? "").localeCompare(a.postedAt ?? "");
}

/** All signals for one company on one run date. Pure function: easy to test, no database. */
export function detectSignals(company: Company, postings: Posting[], runDate: Date, week: number): Signal[] {
  const out: Signal[] = [];
  const open = postings.filter((p) => p.status === "open");

  // 1. Open role: a placeable role, in an allowed place this week, first published in the last 30 days.
  // One per job title: the same role advertised in London and New York is one role, not two.
  const seenOpen = new Set<string>();
  const live = effectivePlaceable(postings)
    .filter((p) => roleInScope(p.location, company.hqCity, week) && fresh(p.postedAt, runDate))
    .sort(ukFirstNewest);
  for (const p of live) {
    if (seenOpen.has(p.titleNorm)) continue;
    seenOpen.add(p.titleNorm);
    out.push({ type: "open_role", detail: `${p.title}${p.location ? `, ${p.location}` : ""}`, signalDate: p.postedAt!, sourceUrl: p.url, posting: p, fn: p.function ?? undefined });
  }

  // 2. Repost: a role Alex could place (so never a Head of role, which is retained work), put up again 21 or
  // more days after it first went up, with the new post in the last 30 days. It counts as a repost only if
  // it is the same posting republished or reopened, or an earlier posting of the same role in the same place
  // that came down before this one went up. A second opening while the first is still up is not a repost.
  const seenRepost = new Set<string>();
  for (const p of effectivePlaceable(postings).sort(ukFirstNewest)) {
    if (seenRepost.has(p.titleNorm) || !roleInScope(p.location, company.hqCity, week)) continue;
    const newestIso = p.reopenedAt ?? p.postedAt;
    const newest = parseDate(newestIso);
    if (!newest || !fresh(newestIso, runDate)) continue;
    const here = new Set(places(p.location));
    const cameDownFirst = (q: Posting) => {
      if (q.status !== "closed") return false;
      const lastUp = parseDate(q.lastSeen);
      return !lastUp || isoDate(lastUp) <= isoDate(newest);
    };
    const earlier = postings
      .filter((q) => q.titleNorm === p.titleNorm && (q.id === p.id || (cameDownFirst(q) && places(q.location).some((x) => here.has(x)))))
      .map((q) => parseDate(q.firstPostedAt ?? q.postedAt ?? q.firstSeen))
      .filter((d): d is Date => !!d)
      .sort((a, b) => a.getTime() - b.getTime())[0];
    if (earlier && daysBetween(earlier, newest) >= RULES.repostGapDays) {
      seenRepost.add(p.titleNorm);
      out.push({
        type: "repost",
        detail: `${p.title} reposted ${dayMonth(newest, runDate)}, first posted ${dayMonth(earlier, runDate)}`,
        signalDate: isoDate(newest),
        sourceUrl: p.url,
        posting: p,
        fn: p.function ?? undefined,
        since: isoDate(earlier),
      });
    }
  }

  // 3. Volume: a team being built. 4 or more ML or data engineering roles (any level, one per title) in
  // Alex's places this week, all first published in the last 30 days, with at least one of them in ML.
  // Solutions, sales, security or general engineering roles never count, and nor do roles in other cities.
  const team = open.filter(
    (p) => (p.function === "ml" || p.function === "data") && roleTypeOk(p.title, p.function) && fresh(p.postedAt, runDate) && roleInScope(p.location, company.hqCity, week),
  );
  const byTitle = new Map<string, Posting>();
  for (const p of team.sort(ukFirstNewest)) if (!byTitle.has(p.titleNorm)) byTitle.set(p.titleNorm, p);
  const roles = [...byTitle.values()];
  if (roles.some((p) => p.function === "ml") && roles.length >= RULES.volumeMinRoles) {
    const dates = roles.map((p) => parseDate(p.postedAt)!).sort((a, b) => a.getTime() - b.getTime());
    const lead = roles.find((p) => isPlaceable(p)) ?? roles[0];
    const label = roles.some((p) => p.function === "data") ? "ML and data engineering" : "ML engineering";
    out.push({
      type: "volume",
      detail: `${roles.length} ${label} roles posted since ${dayMonth(dates[0], runDate)}`,
      signalDate: isoDate(dates[dates.length - 1]),
      sourceUrl: lead.url,
      posting: lead,
      fn: "ml",
      count: roles.length,
      since: isoDate(dates[0]),
      label,
    });
  }
  return out;
}
