import OpenAI from "openai";

/** USD per 1M tokens (input, output). Used to report spend per run and cost per 100 classifications. */
const PRICES: Record<string, [number, number]> = {
  "gpt-5.4-nano": [0.2, 1.25],
  "gpt-5.4-mini": [0.75, 4.5],
  "gpt-5-nano": [0.05, 0.4],
  "gpt-5-mini": [0.25, 2.0],
  "gpt-4.1-mini": [0.4, 1.6],
  "gpt-4.1-nano": [0.1, 0.4],
  "gpt-4o-mini": [0.15, 0.6],
};

export const DEFAULT_MODEL = "gpt-5.4-nano";

export function llmModel(): string {
  return process.env.LLM_MODEL || DEFAULT_MODEL;
}

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const key = Object.keys(PRICES).find((k) => model === k || model.startsWith(`${k}-`));
  const [pin, pout] = key ? PRICES[key] : [0, 0];
  return (inputTokens * pin + outputTokens * pout) / 1_000_000;
}

let client: OpenAI | null = null;
function openai(): OpenAI {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set");
  // LLM_BASE_URL lets the same code run on any OpenAI-compatible API (for example Groq).
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, baseURL: process.env.LLM_BASE_URL || undefined, maxRetries: 3, timeout: 60_000 });
  return client;
}

export interface JsonCallResult<T> {
  data: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

const isReasoningModel = (m: string) => /^(gpt-5|gpt-6|o\d)/.test(m);

/** One chat call that must return JSON matching `schema` (OpenAI structured outputs). */
export async function jsonCall<T>(opts: { system: string; user: string; schemaName: string; schema: Record<string, unknown>; model?: string }): Promise<JsonCallResult<T>> {
  const model = opts.model ?? llmModel();
  const base = {
    model,
    messages: [
      { role: "system" as const, content: opts.system },
      { role: "user" as const, content: opts.user },
    ],
    response_format: { type: "json_schema" as const, json_schema: { name: opts.schemaName, strict: true, schema: opts.schema } },
  };
  // Reasoning models take an effort level instead of temperature; keep effort low, the task is narrow.
  const tuned = isReasoningModel(model) ? { ...base, reasoning_effort: "low" as const } : { ...base, temperature: 0 };
  let res;
  try {
    res = await openai().chat.completions.create(tuned);
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    if (!/reasoning_effort|temperature|unsupported/i.test(msg)) throw e;
    res = await openai().chat.completions.create(base);
  }
  const text = res.choices[0]?.message?.content ?? "";
  const inputTokens = res.usage?.prompt_tokens ?? 0;
  const outputTokens = res.usage?.completion_tokens ?? 0;
  return { data: JSON.parse(text) as T, model: res.model ?? model, inputTokens, outputTokens, costUsd: costUsd(model, inputTokens, outputTokens) };
}
