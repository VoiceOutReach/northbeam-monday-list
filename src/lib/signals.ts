import { RULES } from "./config";
import { dayMonth, daysBetween, parseDate } from "./dates";
import { roleInScope } from "./geo";
import type { Fn } from "./classify";
import type { Company, Posting, Signal } from "./types";

export const FN_LABEL: Record<Fn, string> = { ml: "ML", data: "data", software: "engineering", other: "other" };

/**
 * Placeable roles after the company-level rule from the call notes:
 * a Data Engineer role counts only when the same company also has an ML role open.
 */
export function effectivePlaceable(postings: Posting[]): Posting[] {
  const open = postings.filter((p) => p.status === "open");
  const hasOpenMl = open.some((p) => p.function === "ml");
  return open.filter((p) => p.placeable && (p.function === "ml" || (p.function === "data" && hasOpenMl)));
}

function fresh(date: string | null, runDate: Date): boolean {
  const d = parseDate(date);
  if (!d) return false;
  const age = daysBetween(d, runDate);
  return age >= 0 && age <= RULES.freshDays;
}

/** All signals for one company on one run date. Pure function: easy to test, no database. */
export function detectSignals(company: Company, postings: Posting[], runDate: Date, week: number): Signal[] {
  const out: Signal[] = [];
  const open = postings.filter((p) => p.status === "open");

  // 1. Open role: a placeable role, in an allowed place this week, first published in the last 30 days.
  for (const p of effectivePlaceable(postings)) {
    if (!roleInScope(p.location, company.hqCity, week)) continue;
    if (!fresh(p.postedAt, runDate)) continue;
    out.push({ type: "open_role", detail: `${p.title}${p.location ? `, ${p.location}` : ""}`, signalDate: p.postedAt!, sourceUrl: p.url, posting: p, fn: p.function ?? undefined });
  }

  // 2. Repost: the same ML or data role posted again 21 or more days apart, with the new post in the last 30 days.
  const mlData = postings.filter((p) => p.function === "ml" || p.function === "data");
  const seen = new Set<string>();
  for (const p of mlData.filter((x) => x.status === "open")) {
    if (seen.has(p.titleNorm)) continue;
    const newest = parseDate(p.reopenedAt ?? p.postedAt);
    if (!newest || !fresh(p.reopenedAt ?? p.postedAt, runDate)) continue;
    const earlier = mlData
      .filter((q) => q.titleNorm === p.titleNorm)
      .map((q) => parseDate(q.firstPostedAt ?? q.postedAt ?? q.firstSeen))
      .filter((d): d is Date => !!d)
      .sort((a, b) => a.getTime() - b.getTime())[0];
    if (earlier && daysBetween(earlier, newest) >= RULES.repostGapDays) {
      seen.add(p.titleNorm);
      out.push({ type: "repost", detail: `${p.title} reposted ${dayMonth(newest)}, first posted ${dayMonth(earlier)}`, signalDate: newest.toISOString().slice(0, 10), sourceUrl: p.url, posting: p, fn: p.function ?? undefined });
    }
  }

  // 3. Volume: 4 or more open roles in one function, all first published in the last 30 days.
  for (const fn of ["ml", "data", "software"] as Fn[]) {
    const recent = open.filter((p) => p.function === fn && fresh(p.postedAt, runDate));
    if (recent.length >= RULES.volumeMinRoles) {
      const dates = recent.map((p) => parseDate(p.postedAt)!).sort((a, b) => a.getTime() - b.getTime());
      const lead = recent.find((p) => p.placeable) ?? recent[0];
      out.push({
        type: "volume",
        detail: `${recent.length} ${FN_LABEL[fn]} roles posted since ${dayMonth(dates[0])}`,
        signalDate: dates[dates.length - 1].toISOString().slice(0, 10),
        sourceUrl: lead.url,
        posting: lead,
        fn,
        count: recent.length,
        since: dates[0].toISOString().slice(0, 10),
      });
    }
  }
  return out;
}
