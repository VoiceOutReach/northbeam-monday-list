import labelsRaw from "../../../../evals/labels.json";
import { isAdmin, unauthorized } from "@/lib/auth";
import { runEval, type Label } from "@/lib/evals";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Run the eval on the server (where the model API is reachable). ?model=gpt-5.4-mini to compare models. */
export async function GET(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const model = new URL(req.url).searchParams.get("model") ?? undefined;
  try {
    return Response.json(await runEval(labelsRaw as Label[], model));
  } catch (e) {
    return Response.json({ error: String((e as Error).message ?? e) }, { status: 500 });
  }
}
