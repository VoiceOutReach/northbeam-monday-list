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
  /** The sentence where the ad turns agencies away ("No agency candidates"), read from the whole ad. */
  noAgency: string | null;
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

/** Scam warnings mention recruiters and hiring managers, but never say who the hire reports to. */
const SCAM_WARNING = /claiming to be|\bscam|fraudulent|phishing|impersonat/i;

/** A role word after "report to": "the Manager of the ML Operations team", "our Head of ML", not "investors". */
const REPORTS_TO =
  /\breport(s|ed|ing)?\s+(in)?to\s+(the|our|a|an|your)?\s*[^.]{0,60}?\b(manager|head|lead|leader|director|vp|vice president|cto|ceo|coo|chief|gm|general manager|founders?|principal)\b/i;

/** A sentence that says who the hire reports to, e.g. "You'll report to our Head of ML". */
export function managerHintFrom(text: string): string | null {
  if (!text) return null;
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => !SCAM_WARNING.test(s));
  const hit = sentences.find(
    (s) => REPORTS_TO.test(s) || /\b(hiring manager|line manager)\b/i.test(s) || /\bwork(ing)? directly with (our|the) (cto|head|vp|director)\b/i.test(s),
  );
  return hit ? hit.slice(0, 220).trim() : null;
}

/**
 * Ads that turn agencies away. Alex's brief: "Half of what I send goes to companies that ... only hire
 * through their own team." These lines are usually at the very end of an ad, so they are read from the
 * whole text, never the snippet. "High agency" (a trait) does not match: every pattern needs a refusal.
 */
const AGENCY = String.raw`(recruitment |recruiting |staffing |external |third[- ]party )?(agenc(y|ies)|recruiters?|search firms?|headhunters?)`;
const NO_AGENCY: RegExp[] = [
  // "No agency candidates", "No agencies, please": the refusal is the whole line or sentence, so "no agency fees" in a product pitch does not match.
  new RegExp(String.raw`\bno ${AGENCY}(\s+(candidates|submissions|calls|cvs|resumes|applications|contact|enquiries|inquiries))?,?(\s+please)?\s*([.!;:)(]|$)`, "i"),
  new RegExp(String.raw`\b(do(es)?\s+not|don['’]t|will\s+not|won['’]t|cannot|can['’]t|not)\s+(accept(ing)?|work(ing)?\s+with|engag(e|ing)|us(e|ing)|consider(ing)?|respond(ing)?\s+to|pay(ing)?)\b[^.]{0,80}?\b${AGENCY}\b`, "i"),
  new RegExp(String.raw`\bunsolicited\s+(resumes?|cvs?|candidates?|submissions?|applications?|profiles?)\b[^.]{0,100}?\b(agenc(y|ies)|recruit\w*|third[- ]part(y|ies)|search firms?)\b`, "i"),
  new RegExp(String.raw`\b${AGENCY}\b[^.]{0,80}?\b(will not be (accepted|considered|paid)|not be liable|are not accepted|is not accepted|no fees?|do(es)? not accept|don['’]t accept)\b`, "i"),
  /\bprincipals only\b/i,
];

export function noAgencyFrom(text: string): string | null {
  if (!text) return null;
  // Split on sentence ends and line breaks: "No agency candidates" is often a bare line in a list.
  const sentences = text.split(/(?<=[.!?])\s+|\s*\n+\s*/);
  const hit = sentences.find((s) => NO_AGENCY.some((re) => re.test(s.trim())));
  return hit ? hit.slice(0, 220).trim() : null;
}

export function toIsoDate(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
