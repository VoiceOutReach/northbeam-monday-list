import type { SupabaseClient } from "@supabase/supabase-js";
import seedCompanies from "@/data/seed-companies.json";
import curatedContacts from "@/data/contacts.json";
import { BoardNotFound, fetchBoard, isAts, mapLimit, type Ats } from "./ats";
import { assessCompany, topN } from "./assess";
import { classifyBatch, classifyHash, mightBeMlOrData, prefilterResult, type Classification } from "./classify";
import { listMonday, pilotWeek } from "./dates";
import { CompanyRow, POSTING_COLS, PostingRow, db, must, selectAll, toCompany, toPosting } from "./db";
import { mergeBoard, type ExistingPosting } from "./merge";
import type { Assessment, CuratedContact, ProtectedClient } from "./types";

export type Stage = "seed" | "pull" | "classify" | "assess";
export const ALL_STAGES: Stage[] = ["seed", "pull", "classify", "assess"];

export interface RunOptions {
  agencyId: string;
  trigger: "cron" | "manual";
  stages?: Stage[];
  runDate?: Date;
  /** Stop starting new work after this long, leaving the rest for the next call. Vercel allows 300 s. */
  budgetMs?: number;
  /** Cap on model calls this run (each call classifies up to 8 postings). */
  maxModelCalls?: number;
}

interface SeedCompany {
  name: string;
  ats: string;
  token: string;
  industry: string;
  stage: string;
  headcount: number | null;
  city: string;
  country: string;
  website?: string;
  note?: string;
}

export interface RunStats {
  weekOf: string;
  week: number;
  seeded?: number;
  companies?: number;
  boardsOk?: number;
  boardsNotFound?: string[];
  boardErrors?: string[];
  added?: number;
  updated?: number;
  reopened?: number;
  closed?: number;
  toClassify?: number;
  prefiltered?: number;
  modelClassified?: number;
  cacheHits?: number;
  modelCalls?: number;
  costUsd?: number;
  lists?: Record<string, number>;
  top?: number;
  protectedHeldOut?: string[];
  leftForNextRun?: boolean;
}

/**
 * One weekly run. Safe to run twice: postings upsert on (agency, board, job id), a posting the model already
 * saw is not sent again, missing postings are closed not deleted, and reviewer decisions are never touched.
 */
export async function runWeekly(opts: RunOptions) {
  const started = Date.now();
  const budget = opts.budgetMs ?? 270_000;
  const timeLeft = () => budget - (Date.now() - started);
  const stages = new Set(opts.stages ?? ALL_STAGES);
  const client = db("run", opts.agencyId);
  const runDate = opts.runDate ?? new Date();

  // One run at a time per agency.
  const busy = must(await client.from("runs").select("id,started_at").eq("status", "running").gte("started_at", new Date(Date.now() - 10 * 60_000).toISOString()).limit(1), "check running");
  if (busy.length) return { skipped: true, reason: "Another run started less than 10 minutes ago." };

  const agency = must(await client.from("agencies").select("id,name,term_start").single(), "load agency") as { id: string; name: string; term_start: string };
  const week = pilotWeek(runDate, agency.term_start);
  const weekOf = listMonday(runDate);
  const stats: RunStats = { weekOf, week };
  const run = must(await client.from("runs").insert({ agency_id: opts.agencyId, trigger: opts.trigger, week_of: weekOf }).select("id").single(), "start run") as { id: string };

  try {
    if (stages.has("seed")) stats.seeded = await syncSeeds(client, opts.agencyId);
    if (stages.has("pull")) await pull(client, opts.agencyId, stats, timeLeft);
    if (stages.has("classify")) await classify(client, opts.agencyId, run.id, stats, timeLeft, opts.maxModelCalls ?? 400);
    if (stages.has("assess") && timeLeft() > 20_000) await assess(client, opts.agencyId, { runDate, week, weekOf }, stats);
    const status = stats.leftForNextRun ? "partial" : "done";
    await client.from("runs").update({ status, finished_at: new Date().toISOString(), stats }).eq("id", run.id);
    return { runId: run.id, status, seconds: Math.round((Date.now() - started) / 1000), stats };
  } catch (e) {
    await client.from("runs").update({ status: "failed", finished_at: new Date().toISOString(), stats, error: String((e as Error).message ?? e) }).eq("id", run.id);
    throw e;
  }
}

/** Load the seed list from the repo into companies (upsert, so it is safe to repeat). */
async function syncSeeds(client: SupabaseClient, agencyId: string): Promise<number> {
  if (agencyId !== process.env.DEFAULT_AGENCY_ID) return 0;
  const rows = (seedCompanies as SeedCompany[]).map((s) => ({
    agency_id: agencyId,
    name: s.name,
    ats: s.ats,
    ats_token: s.token,
    industry: s.industry,
    stage: s.stage,
    headcount: s.headcount,
    city: s.city,
    country: s.country,
    website: s.website ?? null,
    seed_note: s.note ?? null,
  }));
  for (let i = 0; i < rows.length; i += 200) must(await client.from("companies").upsert(rows.slice(i, i + 200), { onConflict: "agency_id,ats,ats_token" }), "sync seeds");
  return rows.length;
}

async function pull(client: SupabaseClient, agencyId: string, stats: RunStats, timeLeft: () => number) {
  const companies = must(await client.from("companies").select("id,name,ats,ats_token").eq("active", true).neq("ats", "none"), "load companies") as Array<{ id: string; name: string; ats: string; ats_token: string }>;
  Object.assign(stats, { companies: companies.length, boardsOk: 0, boardsNotFound: [], boardErrors: [], added: 0, updated: 0, reopened: 0, closed: 0 });
  const now = new Date().toISOString();
  await mapLimit(companies, 8, async (c) => {
    if (timeLeft() < 120_000) {
      stats.leftForNextRun = true;
      return;
    }
    if (!isAts(c.ats)) return;
    let raw;
    try {
      raw = await fetchBoard(c.ats as Ats, c.ats_token);
    } catch (e) {
      // A failed fetch never closes postings: we only close what a successful fetch no longer lists.
      const status = e instanceof BoardNotFound ? "not_found" : `error: ${String((e as Error).message).slice(0, 120)}`;
      (e instanceof BoardNotFound ? stats.boardsNotFound! : stats.boardErrors!).push(`${c.name} (${c.ats}:${c.ats_token})`);
      await client.from("companies").update({ last_pull_at: now, last_pull_status: status }).eq("id", c.id);
      return;
    }
    const existing = must(await client.from("postings").select("id,ats_job_id,status,posted_at,first_posted_at,reopened_at").eq("company_id", c.id), "existing postings") as ExistingPosting[];
    const m = mergeBoard(raw, existing, { agencyId, companyId: c.id, ats: c.ats as Ats }, now);
    for (let i = 0; i < m.upserts.length; i += 200) must(await client.from("postings").upsert(m.upserts.slice(i, i + 200), { onConflict: "agency_id,ats,ats_job_id" }), `upsert ${c.name}`);
    if (m.closeIds.length) must(await client.from("postings").update({ status: "closed", closed_at: now }).in("id", m.closeIds), `close ${c.name}`);
    await client.from("companies").update({ last_pull_at: now, last_pull_status: "ok" }).eq("id", c.id);
    stats.boardsOk! += 1;
    stats.added! += m.stats.added;
    stats.updated! += m.stats.updated;
    stats.reopened! += m.stats.reopened;
    stats.closed! += m.stats.closed;
  });
}

async function classify(client: SupabaseClient, agencyId: string, runId: string, stats: RunStats, timeLeft: () => number, maxModelCalls: number) {
  const open = await selectAll<{ id: string; title: string; location: string | null; snippet: string; classify_hash: string | null }>(
    (a, b) => client.from("postings").select("id,title,location,snippet,classify_hash").eq("status", "open").order("id").range(a, b),
    "load open postings",
  );
  const todo = open.map((p) => ({ ...p, hash: classifyHash(p) })).filter((p) => p.hash !== p.classify_hash);
  stats.toClassify = todo.length;
  stats.cacheHits = open.length - todo.length;

  // Titles that cannot be ML or data work are tagged for free.
  const cheap = todo.filter((p) => !mightBeMlOrData(p.title));
  const writes = (items: Array<Classification & { hash: string; model: string | null }>) =>
    client.rpc("apply_classifications", {
      items: items.map((c) => ({ id: c.id, function: c.function, level: c.level, placeable: c.placeable, classify_method: c.method, classify_reason: c.reason, classify_hash: c.hash, classify_model: c.model })),
    });
  for (let i = 0; i < cheap.length; i += 500) {
    must(await writes(cheap.slice(i, i + 500).map((p) => ({ ...prefilterResult({ id: p.id, title: p.title, location: p.location, snippet: p.snippet }), hash: p.hash, model: null }))), "apply prefilter");
  }
  stats.prefiltered = cheap.length;

  // Everything else goes to the model, 8 postings per call, 4 calls at a time.
  const hard = todo.filter((p) => mightBeMlOrData(p.title));
  const batches: (typeof hard)[] = [];
  for (let i = 0; i < hard.length; i += 8) batches.push(hard.slice(i, i + 8));
  let calls = 0;
  let cost = 0;
  let done = 0;
  await mapLimit(batches, 4, async (batch) => {
    if (calls >= maxModelCalls || timeLeft() < 60_000) {
      stats.leftForNextRun = true;
      return;
    }
    calls++;
    const r = await classifyBatch(batch.map((p) => ({ id: p.id, title: p.title, location: p.location, snippet: p.snippet })));
    const hashById = new Map(batch.map((p) => [p.id, p.hash]));
    must(await writes(r.results.map((c) => ({ ...c, hash: hashById.get(c.id)!, model: r.model }))), "apply model results");
    await client.from("llm_calls").insert({ agency_id: agencyId, run_id: runId, purpose: "classify", model: r.model, items: batch.length, input_tokens: r.inputTokens, output_tokens: r.outputTokens, cost_usd: r.costUsd });
    cost += r.costUsd;
    done += batch.length;
  });
  stats.modelCalls = calls;
  stats.modelClassified = done;
  stats.costUsd = Math.round(cost * 1e6) / 1e6;
}

async function assess(client: SupabaseClient, agencyId: string, ctx: { runDate: Date; week: number; weekOf: string }, stats: RunStats) {
  const companies = (must(await client.from("companies").select("id,name,ats,ats_token,industry,stage,headcount,city,country").eq("active", true), "load companies") as CompanyRow[]).map(toCompany);
  const postings = (await selectAll<PostingRow>((a, b) => client.from("postings").select(POSTING_COLS).order("id").range(a, b), "load postings")).map(toPosting);
  const protectedClients = (must(await client.from("protected_clients").select("name,last_fee_date"), "load protected") as Array<{ name: string; last_fee_date: string }>).map((p): ProtectedClient => ({ name: p.name, lastFeeDate: p.last_fee_date }));
  const byCompany = new Map<string, typeof postings>();
  for (const p of postings) byCompany.set(p.companyId, [...(byCompany.get(p.companyId) ?? []), p]);

  const assessments = companies.map((c) => assessCompany(c, byCompany.get(c.id) ?? [], { runDate: ctx.runDate, week: ctx.week, protectedClients, contacts: curatedContacts as CuratedContact[] }));
  const top = topN(assessments);

  // Signals and lists are derived data: replace this week's rows so a re-run leaves exactly one copy.
  must(await client.from("signals").delete().eq("week_of", ctx.weekOf), "clear week signals");
  const sigRows = assessments.flatMap((a) => a.signals.map((s) => ({ agency_id: agencyId, company_id: a.company.id, week_of: ctx.weekOf, type: s.type, detail: s.detail, signal_date: s.signalDate, source_url: s.sourceUrl })));
  for (let i = 0; i < sigRows.length; i += 500) must(await client.from("signals").insert(sigRows.slice(i, i + 500)), "insert signals");

  const weekRows = assessments.map((a) => ({
    agency_id: agencyId,
    company_id: a.company.id,
    week_of: ctx.weekOf,
    list: a.list,
    icp_fit: a.icpFit,
    icp_notes: a.icpNotes,
    protected_until: a.protectedUntil,
    score: a.score || null,
    signal_summary: summary(a),
    signal_date: a.lead?.signalDate ?? null,
    updated_at: new Date().toISOString(),
  }));
  for (let i = 0; i < weekRows.length; i += 500) must(await client.from("company_weeks").upsert(weekRows.slice(i, i + 500), { onConflict: "agency_id,company_id,week_of" }), "upsert lists");

  await upsertReviewItems(client, agencyId, ctx.weekOf, top);

  stats.lists = { open_role: 0, other_signal: 0, no_signal: 0 };
  for (const a of assessments) stats.lists[a.list]++;
  stats.top = top.length;
  stats.protectedHeldOut = assessments.filter((a) => a.protectedUntil).map((a) => `${a.company.name} (until ${a.protectedUntil})`);
}

function summary(a: Assessment): string | null {
  if (!a.lead) return null;
  const extra = a.signals.filter((s) => s !== a.lead).length;
  return extra ? `${a.lead.detail} (+${extra} more signal${extra > 1 ? "s" : ""})` : a.lead.detail;
}

interface ExistingItem {
  id: string;
  company_id: string;
  status: string;
  approved_message: string | null;
}

/**
 * Write the top 20. A pending item gets the fresh draft. A decided item keeps the reviewer's status and
 * text; if the new draft differs from what was approved, it is flagged instead of replaced.
 */
async function upsertReviewItems(client: SupabaseClient, agencyId: string, weekOf: string, top: Assessment[]) {
  const existing = must(await client.from("review_items").select("id,company_id,status,approved_message").eq("week_of", weekOf), "load review items") as ExistingItem[];
  const byCompany = new Map(existing.map((e) => [e.company_id, e]));
  const topIds = new Set(top.map((a) => a.company.id));

  for (const [i, a] of top.entries()) {
    const fields = {
      list: a.list,
      rank: i + 1,
      in_top: true,
      score: a.score,
      score_reason: a.scoreReason,
      signal_summary: summary(a),
      signal_date: a.lead?.signalDate ?? null,
      source_url: a.lead?.sourceUrl ?? null,
      contact_name: a.contact?.name ?? null,
      contact_title: a.contact?.title ?? null,
      contact_reason: a.contact?.reason ?? null,
      contact_source: a.contact?.source ?? null,
      check_first: a.checkFirst,
      draft_message: a.message!,
      draft_followup: a.followUp,
    };
    const ex = byCompany.get(a.company.id);
    if (!ex) {
      must(await client.from("review_items").insert({ agency_id: agencyId, company_id: a.company.id, week_of: weekOf, ...fields }), "insert review item");
    } else {
      const changed = ex.status === "approved" && ex.approved_message !== null && ex.approved_message !== a.message;
      must(await client.from("review_items").update({ ...fields, changed_since_approval: changed }).eq("id", ex.id), "update review item");
    }
  }
  const dropped = existing.filter((e) => !topIds.has(e.company_id)).map((e) => e.id);
  if (dropped.length) must(await client.from("review_items").update({ in_top: false, rank: null }).in("id", dropped), "drop from top");
}

