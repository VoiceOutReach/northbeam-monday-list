/**
 * Eval: precision and recall of the model classifier against the keyword baseline, on 50+ hand labels,
 * plus the cost of classifying 100 postings and the main error patterns.
 *
 *   OPENAI_API_KEY=... npx tsx evals/eval.ts [model]
 *
 * Writes evals/results.json. The same eval runs on the deployed app at GET /api/evals.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { runEval, type Label } from "../src/lib/evals";

const labels = JSON.parse(readFileSync(new URL("./labels.json", import.meta.url), "utf8")) as Label[];
const report = await runEval(labels, process.argv[2]);
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
console.log(`${report.labels} labels (${report.positives} placeable), model ${report.model}`);
for (const k of ["keyword", "modelOnly", "classifier", "pipeline"] as const) {
  const s = report[k];
  console.log(`${k.padEnd(10)} precision ${pct(s.precision)}  recall ${pct(s.recall)}  f1 ${s.f1}  (tp ${s.tp}, fp ${s.fp}, fn ${s.fn})`);
}
console.log(`cost per 100 postings: $${report.costPer100Usd} (${report.tokensPer100.input} in / ${report.tokensPer100.output} out tokens)`);
for (const e of report.errors) console.log(`- ${e.company}: "${e.title}" truth=${e.truth} keyword=${e.keyword} model=${e.model} (${e.modelReason})`);
