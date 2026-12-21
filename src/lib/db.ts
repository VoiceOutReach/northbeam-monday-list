import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./config";
import type { Company, Posting } from "./types";
import type { Fn, Level } from "./classify";

export type Actor = "run" | "owner" | "read";

/**
 * Supabase client scoped to one agency. The publishable key only gets what row level security allows,
 * and every policy checks agency_id against the x-agency-id header set here, on the server.
 * x-actor lets the database refuse any attempt by a run to change a reviewer's decision.
 */
export function db(actor: Actor, agencyId: string = defaultAgencyId()): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-agency-id": agencyId, "x-actor": actor } },
  });
}

export function defaultAgencyId(): string {
  return env("DEFAULT_AGENCY_ID");
}

/** Throw on a Supabase error, return data otherwise. */
export function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
}

// Row shapes ---------------------------------------------------------------------------------------

export interface CompanyRow {
  id: string;
  name: string;
  ats: string;
  ats_token: string;
  industry: string;
  stage: string;
  headcount: number | null;
  city: string | null;
  country: string | null;
}

export function toCompany(r: CompanyRow): Company {
  return { id: r.id, name: r.name, ats: r.ats, atsToken: r.ats_token, industry: r.industry as Company["industry"], stage: r.stage as Company["stage"], headcount: r.headcount, hqCity: r.city, country: r.country };
}

export interface PostingRow {
  id: string;
  company_id: string;
  ats_job_id: string;
  title: string;
  title_norm: string;
  location: string | null;
  url: string | null;
  snippet: string;
  manager_hint: string | null;
  no_agency: string | null;
  posted_at: string | null;
  first_posted_at: string | null;
  first_seen: string;
  last_seen: string;
  closed_at: string | null;
  reopened_at: string | null;
  status: "open" | "closed";
  function: string | null;
  level: string | null;
  placeable: boolean | null;
  classify_reason: string | null;
  classify_hash?: string | null;
}

export const POSTING_COLS =
  "id,company_id,ats_job_id,title,title_norm,location,url,snippet,manager_hint,no_agency,posted_at,first_posted_at,first_seen,last_seen,closed_at,reopened_at,status,function,level,placeable,classify_reason,classify_hash";

export function toPosting(r: PostingRow): Posting {
  return {
    id: r.id,
    companyId: r.company_id,
    atsJobId: r.ats_job_id,
    title: r.title,
    titleNorm: r.title_norm,
    location: r.location,
    url: r.url,
    snippet: r.snippet,
    managerHint: r.manager_hint,
    noAgency: r.no_agency ?? null,
    postedAt: r.posted_at,
    firstPostedAt: r.first_posted_at,
    firstSeen: r.first_seen,
    lastSeen: r.last_seen,
    closedAt: r.closed_at,
    reopenedAt: r.reopened_at,
    status: r.status,
    function: (r.function as Fn) ?? null,
    level: (r.level as Level) ?? null,
    placeable: r.placeable,
    classifyReason: r.classify_reason,
  };
}

/** Read every row of a query, 1000 at a time (PostgREST caps a single response). */
export async function selectAll<T>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = must(await make(from, from + 999), what);
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
