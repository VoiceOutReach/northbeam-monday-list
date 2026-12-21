import { classifyBatch, keywordBaseline, mightBeMlOrData, type Fn } from "./classify";
import { llmModel } from "./llm";
import { mapLimit } from "./ats";

/** One hand-labelled posting. Labels are never shown to the classifier as examples. */
export interface Label {
  id: string;
  company: string;
  title: string;
  location: string | null;
  snippet: string;
  placeable: boolean;
  function?: Fn;
  note?: string;
}

export interface Scores {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  f1: number;
}

function scores(pairs: Array<[boolean, boolean]>): Scores {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const [pred, truth] of pairs) {
    if (pred && truth) tp++;
    else if (pred && !truth) fp++;
    else if (!pred && truth) fn++;
    else tn++;
  }
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { tp, fp, fn, tn, precision: r(precision), recall: r(recall), f1: r(f1) };
}

export interface EvalReport {
  model: string;
  labels: number;
  positives: number;
  keyword: Scores;
  /** The model's answers alone, before the code checks. */
  modelOnly: Scores;
  /** Model plus the code checks: what the weekly run stores. */
  classifier: Scores;
  /** The real pipeline: free title prefilter first, model only for what passes it. */
  pipeline: Scores;
  costPer100Usd: number;
  tokensPer100: { input: number; output: number };
  errors: Array<{ title: string; company: string; truth: boolean; keyword: boolean; model: boolean; modelReason: string; note?: string }>;
}

/** Score the keyword baseline and the model on the hand labels, and price 100 classifications. */
export async function runEval(labels: Label[], model = llmModel()): Promise<EvalReport> {
  const batches: Label[][] = [];
  for (let i = 0; i < labels.length; i += 8) batches.push(labels.slice(i, i + 8));
  let cost = 0, inTok = 0, outTok = 0;
  const pred = new Map<string, { placeable: boolean; modelPlaceable: boolean; reason: string }>();
  await mapLimit(batches, 4, async (b) => {
    const r = await classifyBatch(b.map((l) => ({ id: l.id, title: l.title, location: l.location, snippet: l.snippet })), model);
    cost += r.costUsd;
    inTok += r.inputTokens;
    outTok += r.outputTokens;
    for (const x of r.results) pred.set(x.id, { placeable: x.placeable, modelPlaceable: x.modelPlaceable ?? x.placeable, reason: x.reason });
  });
  const kw = labels.map((l) => keywordBaseline(l.title).placeable);
  const raw = labels.map((l) => pred.get(l.id)?.modelPlaceable ?? false);
  const md = labels.map((l) => pred.get(l.id)?.placeable ?? false);
  const pipe = labels.map((l, i) => mightBeMlOrData(l.title) && md[i]);
  const per100 = (x: number) => (x / labels.length) * 100;
  return {
    model,
    labels: labels.length,
    positives: labels.filter((l) => l.placeable).length,
    keyword: scores(labels.map((l, i) => [kw[i], l.placeable])),
    modelOnly: scores(labels.map((l, i) => [raw[i], l.placeable])),
    classifier: scores(labels.map((l, i) => [md[i], l.placeable])),
    pipeline: scores(labels.map((l, i) => [pipe[i], l.placeable])),
    costPer100Usd: Math.round(per100(cost) * 1e5) / 1e5,
    tokensPer100: { input: Math.round(per100(inTok)), output: Math.round(per100(outTok)) },
    errors: labels
      .map((l, i) => ({ title: l.title, company: l.company, truth: l.placeable, keyword: kw[i], model: md[i], modelReason: pred.get(l.id)?.reason ?? "", note: l.note }))
      .filter((e) => e.truth !== e.model || e.truth !== e.keyword),
  };
}
