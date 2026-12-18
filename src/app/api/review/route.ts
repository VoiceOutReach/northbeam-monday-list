import { db, must } from "@/lib/db";
import { listMonday, pilotWeek } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** Everything the review page shows for one week. No login, per the brief: the agency is set on the server. */
export async function GET(req: Request) {
  try {
    const client = db("read");
    const url = new URL(req.url);
    const agency = must(await client.from("agencies").select("name,term_start").single(), "agency") as { name: string; term_start: string };
    const latest = must(await client.from("review_items").select("week_of").order("week_of", { ascending: false }).limit(1), "latest week") as Array<{ week_of: string }>;
    const weekOf = url.searchParams.get("week") ?? latest[0]?.week_of ?? listMonday(new Date());

    const [items, weeks, runs] = await Promise.all([
      client
        .from("review_items")
        .select("id,rank,list,in_top,score_reason,signal_summary,signal_date,source_url,contact_name,contact_title,contact_reason,contact_source,check_first,draft_message,draft_followup,final_message,status,changed_since_approval,updated_at,companies(name,industry,stage,headcount,city,website),decisions(action,comment,new_message,decided_by,decided_at)")
        .eq("week_of", weekOf)
        .eq("in_top", true)
        .order("rank"),
      client.from("company_weeks").select("list,icp_fit,icp_notes,protected_until,signal_summary,signal_date,score,companies(name,city,industry,stage,headcount)").eq("week_of", weekOf),
      client.from("runs").select("started_at,finished_at,status,stats").order("started_at", { ascending: false }).limit(1),
    ]);
    const rows = must(items, "review items") as unknown as ReviewRow[];
    const lists = must(weeks, "lists") as unknown as WeekRow[];

    const counts = { open_role: 0, other_signal: 0, no_signal: 0 } as Record<string, number>;
    for (const w of lists) counts[w.list]++;

    return Response.json({
      agency: agency.name,
      weekOf,
      week: pilotWeek(new Date(`${weekOf}T07:00:00Z`), agency.term_start),
      lastRun: (must(runs, "runs") as unknown[])[0] ?? null,
      counts,
      items: rows.map((r) => ({
        id: r.id,
        rank: r.rank,
        list: r.list,
        company: r.companies,
        scoreReason: r.score_reason,
        signalSummary: r.signal_summary,
        signalDate: r.signal_date,
        sourceUrl: r.source_url,
        contact: { name: r.contact_name, title: r.contact_title, reason: r.contact_reason, source: r.contact_source },
        checkFirst: r.check_first ?? [],
        draftMessage: r.draft_message,
        followUp: r.draft_followup,
        finalMessage: r.final_message,
        status: r.status,
        changedSinceApproval: r.changed_since_approval,
        decisions: [...(r.decisions ?? [])].sort((a, b) => b.decided_at.localeCompare(a.decided_at)),
      })),
      heldOut: lists.filter((w) => w.protected_until).map((w) => ({ name: w.companies?.name, until: w.protected_until, list: w.list, signalSummary: w.signal_summary })),
      companies: lists
        .map((w) => ({ name: w.companies?.name ?? "", city: w.companies?.city, list: w.list, icpFit: w.icp_fit, icpNotes: w.icp_notes, protectedUntil: w.protected_until, signalSummary: w.signal_summary, signalDate: w.signal_date, score: w.score }))
        .sort((a, b) => a.list.localeCompare(b.list) || (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name)),
    });
  } catch (e) {
    return Response.json({ error: String((e as Error).message ?? e) }, { status: 500 });
  }
}

interface ReviewRow {
  id: string;
  rank: number;
  list: string;
  score_reason: string;
  signal_summary: string;
  signal_date: string;
  source_url: string;
  contact_name: string | null;
  contact_title: string | null;
  contact_reason: string | null;
  contact_source: string | null;
  check_first: string[];
  draft_message: string;
  draft_followup: string | null;
  final_message: string | null;
  status: string;
  changed_since_approval: boolean;
  companies: { name: string; industry: string; stage: string; headcount: number | null; city: string | null; website: string | null };
  decisions: Array<{ action: string; comment: string | null; new_message: string | null; decided_by: string; decided_at: string }>;
}

interface WeekRow {
  list: string;
  icp_fit: boolean;
  icp_notes: string[];
  protected_until: string | null;
  signal_summary: string | null;
  signal_date: string | null;
  score: number | null;
  companies: { name: string; city: string | null; industry: string; stage: string; headcount: number | null } | null;
}
