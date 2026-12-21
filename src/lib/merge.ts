import type { Ats, RawPosting } from "./ats/common";
import { normalizeTitle } from "./classify";

export interface ExistingPosting {
  id: string;
  ats_job_id: string;
  status: "open" | "closed";
  posted_at: string | null;
  first_posted_at: string | null;
  reopened_at: string | null;
}

export interface PostingUpsert {
  agency_id: string;
  company_id: string;
  ats: Ats;
  ats_job_id: string;
  title: string;
  title_norm: string;
  location: string | null;
  url: string | null;
  department: string | null;
  snippet: string;
  manager_hint: string | null;
  no_agency: string | null;
  posted_at: string | null;
  first_posted_at: string | null;
  last_seen: string;
  status: "open";
  closed_at: null;
  reopened_at: string | null;
}

const minDate = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

/**
 * Merge one board's current postings with what we already stored. Pure and idempotent:
 * the same board twice gives the same rows. Postings missing from the board are closed, never deleted.
 */
export function mergeBoard(
  raw: RawPosting[],
  existing: ExistingPosting[],
  ids: { agencyId: string; companyId: string; ats: Ats },
  nowIso: string,
): { upserts: PostingUpsert[]; closeIds: string[]; stats: { added: number; updated: number; reopened: number; closed: number } } {
  const byJob = new Map(existing.map((e) => [e.ats_job_id, e]));
  const seen = new Set<string>();
  const upserts: PostingUpsert[] = [];
  let added = 0;
  let reopened = 0;
  for (const r of raw) {
    if (seen.has(r.atsJobId)) continue; // some boards list the same job twice
    seen.add(r.atsJobId);
    const ex = byJob.get(r.atsJobId);
    if (!ex) added++;
    const isReopen = ex?.status === "closed";
    if (isReopen) reopened++;
    upserts.push({
      agency_id: ids.agencyId,
      company_id: ids.companyId,
      ats: ids.ats,
      ats_job_id: r.atsJobId,
      title: r.title,
      title_norm: normalizeTitle(r.title),
      location: r.location,
      url: r.url,
      department: r.department,
      snippet: r.snippet,
      manager_hint: r.managerHint,
      no_agency: r.noAgency,
      posted_at: r.postedAt,
      // Keep the earliest publish date: if a board republishes a job, this is how we see the repost.
      first_posted_at: minDate(ex?.first_posted_at ?? null, r.postedAt),
      last_seen: nowIso,
      status: "open",
      closed_at: null,
      reopened_at: isReopen ? nowIso : (ex?.reopened_at ?? null),
    });
  }
  const closeIds = existing.filter((e) => e.status === "open" && !seen.has(e.ats_job_id)).map((e) => e.id);
  return { upserts, closeIds, stats: { added, updated: upserts.length - added, reopened, closed: closeIds.length } };
}
