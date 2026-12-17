export type Ats = "greenhouse" | "lever" | "ashby" | "workable";

/** One open role, normalised across job boards. */
export interface RawPosting {
  atsJobId: string;
  title: string;
  location: string | null;
  url: string | null;
  /** The board's own publish date (YYYY-MM-DD): first_published, createdAt, publishedAt or published_on. */
  postedAt: string | null;
  department: string | null;
  /** About 300 characters of the description: the only text the classifier sees. */
  snippet: string;
  /** A sentence naming who the role reports to or the hiring manager, if the ad has one. */
  managerHint: string | null;
}

export class BoardNotFound extends Error {}

const UA = "NorthbeamMondayList/1.0 (public job board reader; contact via repo README)";

export async function getJson<T>(url: string, timeoutMs = 15000): Promise<{ status: number; body: T | null }> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: ctrl.signal, cache: "no-store" });
    if (res.status === 404) return { status: 404, body: null };
    if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
    return { status: res.status, body: (await res.json()) as T };
  } finally {
    clearTimeout(t);
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

/** HTML (possibly entity-escaped, as Greenhouse sends it) to plain text. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  let s = html;
  // Greenhouse escapes the HTML once; unescape before stripping tags.
  for (let i = 0; i < 2; i++) s = s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e) => ENTITIES[e] ?? " ");
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<\/(p|div|li|h[1-6]|br)>|<br\s*\/?>/gi, ". ");
  s = s.replace(/<[^>]+>/g, " ");
  s = s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  return s.replace(/\s*\.\s*\./g, ".").replace(/\s+/g, " ").trim();
}

const BOILERPLATE = /^(about (us|the company)|who we are|our mission|at [a-z0-9 ]+,? we)/i;

/**
 * The 300 characters most useful for classifying the role: skip a leading "about us" block
 * when the ad has a "the role" / "what you'll do" section.
 */
export function snippetFrom(text: string, max = 300): string {
  if (!text) return "";
  const markers = /(about the role|the role|what you('|’)ll do|what you will do|responsibilities|in this role|the opportunity|your role)\b/i;
  const m = text.match(markers);
  let start = 0;
  if (m && m.index !== undefined && (BOILERPLATE.test(text) || m.index < 1200)) start = m.index;
  const s = text.slice(start, start + max + 40).trim();
  return s.length > max ? s.slice(0, s.lastIndexOf(" ", max) > 0 ? s.lastIndexOf(" ", max) : max) : s;
}

/** A sentence that says who the hire reports to, e.g. "You'll report to our Head of ML". */
export function managerHintFrom(text: string): string | null {
  if (!text) return null;
  const sentences = text.split(/(?<=[.!?])\s+/);
  const hit = sentences.find((s) => /\b(report(s|ing)? (in)?to|hiring manager|line manager|work(ing)? directly with (our|the) (cto|head|vp|director))\b/i.test(s));
  return hit ? hit.slice(0, 220).trim() : null;
}

export function toIsoDate(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
