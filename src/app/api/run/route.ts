import { isAdmin, unauthorized } from "@/lib/auth";
import { defaultAgencyId } from "@/lib/db";
import { ALL_STAGES, runWeekly, type Stage } from "@/lib/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * The weekly run. Vercel Cron calls it every Monday at 06:00 UTC (see vercel.json).
 * Manual: GET /api/run?stages=pull,classify,assess with the CRON_SECRET bearer token.
 * Optional: ?date=2026-12-21 to run as of a given day (used to show week 3 rules), ?maxModelCalls=50.
 */
export async function GET(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const url = new URL(req.url);
  const stages = (url.searchParams.get("stages")?.split(",").filter((s): s is Stage => (ALL_STAGES as string[]).includes(s)) ?? ALL_STAGES) as Stage[];
  const date = url.searchParams.get("date");
  const maxModelCalls = Number(url.searchParams.get("maxModelCalls") ?? "") || undefined;
  const isCron = (req.headers.get("user-agent") ?? "").includes("vercel-cron");
  try {
    const result = await runWeekly({
      agencyId: url.searchParams.get("agency") ?? defaultAgencyId(),
      trigger: isCron ? "cron" : "manual",
      stages,
      runDate: date ? new Date(`${date}T07:00:00Z`) : undefined,
      maxModelCalls,
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: String((e as Error).message ?? e) }, { status: 500 });
  }
}
