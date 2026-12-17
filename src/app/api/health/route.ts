import { isAdmin, unauthorized } from "@/lib/auth";
import { db, defaultAgencyId } from "@/lib/db";
import { llmModel } from "@/lib/llm";

export const dynamic = "force-dynamic";

/** Setup check: env vars present, database reachable, isolation holding. Never returns secret values. */
export async function GET(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const env = Object.fromEntries(["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "DEFAULT_AGENCY_ID", "OPENAI_API_KEY", "CRON_SECRET"].map((k) => [k, !!process.env[k]]));
  const out: Record<string, unknown> = { env, model: llmModel() };
  try {
    const nb = db("read");
    const agency = await nb.from("agencies").select("name").single();
    const companies = await nb.from("companies").select("id", { count: "exact", head: true });
    out.agency = agency.data?.name ?? agency.error?.message;
    out.companies = companies.count;
    // Isolation: with no agency header, row level security must return nothing at all.
    const anon = db("read", "00000000-0000-0000-0000-000000000000");
    const leak = await anon.from("companies").select("id", { count: "exact", head: true });
    out.isolation = leak.count === 0 ? "ok: an unknown agency sees 0 companies" : `LEAK: ${leak.count} rows visible`;
    const runs = await nb.from("runs").select("started_at,status,stats").order("started_at", { ascending: false }).limit(1);
    out.lastRun = runs.data?.[0] ?? null;
  } catch (e) {
    out.dbError = String((e as Error).message ?? e);
  }
  out.agencyId = defaultAgencyId();
  return Response.json(out);
}
