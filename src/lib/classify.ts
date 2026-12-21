import { createHash } from "node:crypto";
import { jsonCall } from "./llm";

export type Fn = "ml" | "data" | "software" | "other";
export type Level = "intern_grad" | "junior" | "mid" | "senior" | "staff" | "principal" | "manager_or_above" | "unknown";

export interface ClassifyInput {
  id: string;
  title: string;
  location: string | null;
  snippet: string;
}

export interface Classification {
  id: string;
  function: Fn;
  level: Level;
  placeable: boolean;
  reason: string;
  method: "model" | "prefilter";
  /** The model's own placeable answer, before the code checks (kept for the eval). */
  modelPlaceable?: boolean;
}

/** Title without location suffixes, punctuation or case, so the same role matches across reposts. */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+[-–—|]\s+(london|manchester|new york|nyc|boston|uk|united kingdom|remote|hybrid|us|usa)\b.*$/i, "")
    .replace(/\((london|manchester|new york|nyc|boston|uk|remote|hybrid|[^)]*remote[^)]*)\)/gi, "")
    .replace(/[^a-z0-9+ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Cheap first pass: only titles that could be ML or data work go to the model.
 * Everything else is tagged without a model call, so most postings cost nothing.
 */
export function mightBeMlOrData(title: string): boolean {
  return /\b(ml|mle|mlops|llmops|machine learning|ai|a\.i\.|artificial intelligence|genai|gen ai|generative|llm|nlp|computer vision|deep learning|data|research engineer|research scientist|applied scientist|perception|recommendation|recommender|ranking|search relevance|personali[sz]ation|inference|model)\b/i.test(title);
}

/** Function guess used when a title never reaches the model (for volume signals). */
export function heuristicFunction(title: string): Fn {
  if (/\b(machine learning|ml|mle|mlops)\b/i.test(title)) return "ml";
  if (/\bdata engineer/i.test(title)) return "data";
  if (/\b(engineer|developer|sre|devops|platform|backend|back end|frontend|front end|full ?stack|mobile|ios|android|qa|test automation|security|infrastructure|architect)\b/i.test(title)) return "software";
  return "other";
}

/** The keyword baseline the brief asks the classifier to beat. */
export function keywordBaseline(title: string): { placeable: boolean; function: Fn } {
  const t = title.toLowerCase();
  const fn: Fn = /(machine learning|ml engineer|ml platform)/.test(t) ? "ml" : /data engineer/.test(t) ? "data" : "other";
  const placeable = /(senior|staff|principal)/.test(t) && /(machine learning|ml engineer|ml platform|data engineer)/.test(t) && !/(head of|director|vp|manager|intern|graduate)/.test(t);
  return { placeable, function: fn };
}

/**
 * Code checks that run after the model, so a model slip cannot put a role on the list that Alex does not place.
 * The launch brief's roles: Senior, Staff and Principal ML Engineer; Senior Data Engineer; ML Platform Engineer.
 */
const NOT_ALEXS_ROLE =
  /\b(scientists?|data science|researchers?|analysts?|model developers?|actuar\w*|solutions?|sales|pre-?sales|forward[- ]deployed|architects?|support|advocates?|evangelists?|consultants?|product managers?|program managers?|project managers?|designers?|recruiters?|writers?)\b/i;
const ML_TITLE =
  /\b(machine learning|ml|mle|mlops|llmops|ai|a\.i\.|artificial intelligence|genai|gen ai|generative|llms?|nlp|computer vision|deep learning|perception|recommend\w*|ranking|personali[sz]ation|inference|models?)\b/i;
const DATA_TITLE = /\bdata (engineer\w*|platform|infrastructure|pipelines?)\b/i;

/** Is the title one of the roles Alex places? Scientists, analysts, solutions, architect and similar roles are not. */
export function roleTypeOk(title: string, fn: Fn | null | undefined): boolean {
  if (NOT_ALEXS_ROLE.test(title)) return false;
  if (fn === "ml") return ML_TITLE.test(title);
  if (fn === "data") return DATA_TITLE.test(title);
  return false;
}

/** "Member of Technical Staff" is a flat title at AI companies, not a staff level: the level must come from elsewhere. */
export function levelOnlyFromMts(title: string): boolean {
  if (!/\bmember of (the )?technical staff\b|\bmts\b/i.test(title)) return false;
  const rest = title.replace(/\bmember of (the )?technical staff\b|\bmts\b/gi, " ");
  return !/\b(senior|sr\.?|staff|principal|lead|iii|iv|l[5-9])\b/i.test(rest);
}

/** The model's placeable answer, kept only if the code checks agree. Used on fresh and on stored answers. */
export function placeableByCode(p: { title: string; function: Fn | null | undefined; level: Level | null | undefined; placeable: boolean | null | undefined }): boolean {
  if (!p.placeable) return false;
  if (p.function !== "ml" && p.function !== "data") return false;
  if (!["senior", "staff", "principal"].includes(p.level ?? "")) return false;
  if (levelOnlyFromMts(p.title)) return false;
  return roleTypeOk(p.title, p.function);
}

/** Hash of exactly the fields the model sees. Unchanged hash means no second model call. */
export function classifyHash(i: Pick<ClassifyInput, "title" | "location" | "snippet">): string {
  return createHash("sha256").update(`${i.title}\n${i.location ?? ""}\n${i.snippet}`).digest("hex");
}

export const CLASSIFIER_SYSTEM = `You tag job postings for Northbeam Talent, a London recruitment agency.

Northbeam places: Senior, Staff and Principal Machine Learning Engineers, ML Platform / MLOps / ML infrastructure engineers, and Senior Data Engineers.

For each posting return:
- function:
  "ml" = the job builds, trains, fine-tunes, evaluates, serves or scales machine learning models or ML systems (ML engineer, applied ML/AI engineer who works on models, MLOps / ML platform / ML infrastructure, research engineer who ships models).
  "data" = data engineering: pipelines, warehouses, data platforms (not analytics, BI, reporting or data analyst work).
  "software" = other engineering, including product engineers who only call third-party LLM APIs, agent or prompt plumbing with no model training, evaluation or ML systems work.
  "other" = everything else (analysts, data scientists, research scientists, model developers, solutions, sales, architects, product, ops, legal).
- level: "intern_grad", "junior", "mid", "senior", "staff", "principal", "manager_or_above" (Head of, Director, VP, Chief, Engineering Manager, any people-manager role), or "unknown".
  Use the title first. "Lead" as an individual contributor counts as senior. "Member of Technical Staff" is a flat title, not a staff level. If the title has no level, use the description (5+ years asked for = senior); otherwise "unknown".
- placeable: true only if function is "ml" or "data" AND level is "senior", "staff" or "principal". Manager and Head of roles are retained search and outside the pilot, so they are never placeable. "unknown" level is not placeable.
- reason: at most 15 words, plain English, saying what decided it.

Judge only from the title, location and snippet given. Do not guess facts that are not there.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["results"],
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "function", "level", "placeable", "reason"],
        properties: {
          id: { type: "string" },
          function: { type: "string", enum: ["ml", "data", "software", "other"] },
          level: { type: "string", enum: ["intern_grad", "junior", "mid", "senior", "staff", "principal", "manager_or_above", "unknown"] },
          placeable: { type: "boolean" },
          reason: { type: "string" },
        },
      },
    },
  },
} as const;

export interface BatchResult {
  results: Classification[];
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** Classify up to ~10 postings in one model call. Only title, location and a 300-character snippet are sent. */
export async function classifyBatch(items: ClassifyInput[], model?: string): Promise<BatchResult> {
  const user = JSON.stringify(items.map((i) => ({ id: i.id, title: i.title, location: i.location ?? "", snippet: i.snippet.slice(0, 300) })));
  const r = await jsonCall<{ results: Omit<Classification, "method">[] }>({ system: CLASSIFIER_SYSTEM, user, schemaName: "postings", schema: SCHEMA, model });
  const byId = new Map(r.data.results.map((x) => [x.id, x]));
  const results = items.map((i): Classification => {
    const x = byId.get(i.id);
    if (!x) return { id: i.id, function: heuristicFunction(i.title), level: "unknown", placeable: false, reason: "model returned no answer", method: "model" };
    // Enforce the rules in code too, so a model slip cannot make a manager, scientist or unlevelled role placeable.
    const level: Level = levelOnlyFromMts(i.title) && x.level === "staff" ? "unknown" : x.level;
    const placeable = placeableByCode({ title: i.title, function: x.function, level, placeable: x.placeable });
    return { ...x, level, placeable, modelPlaceable: x.placeable, method: "model" };
  });
  return { results, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd: r.costUsd };
}

/** Tag a posting that never reaches the model. */
export function prefilterResult(i: ClassifyInput): Classification {
  return { id: i.id, function: heuristicFunction(i.title), level: "unknown", placeable: false, reason: "title is not ML or data work", method: "prefilter" };
}
