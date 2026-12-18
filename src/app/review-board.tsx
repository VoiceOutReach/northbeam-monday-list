"use client";

import { useCallback, useEffect, useState } from "react";
import { lintMessage } from "@/lib/lint";

type Decision = { action: string; comment: string | null; new_message: string | null; decided_by: string; decided_at: string };
type Status = "pending" | "approved" | "sent_back" | "rewritten";
type Item = {
  id: string;
  rank: number;
  list: "open_role" | "other_signal";
  company: { name: string; industry: string; stage: string; headcount: number | null; city: string | null; website: string | null };
  scoreReason: string;
  signalSummary: string;
  signalDate: string | null;
  sourceUrl: string | null;
  contact: { name: string | null; title: string | null; reason: string | null; source: string | null };
  checkFirst: string[];
  draftMessage: string;
  followUp: string | null;
  finalMessage: string | null;
  status: Status;
  changedSinceApproval: boolean;
  decisions: Decision[];
};
type Company = { name: string; city: string | null; list: string; icpFit: boolean; icpNotes: string[]; protectedUntil: string | null; signalSummary: string | null; signalDate: string | null };
type RunStats = {
  seeded?: number;
  boardsOk?: number;
  boardErrors?: string[];
  added?: number;
  updated?: number;
  closed?: number;
  reopened?: number;
  cacheHits?: number;
  modelCalls?: number;
  costUsd?: number;
};
type Data = {
  agency: string;
  weekOf: string;
  week: number;
  lastRun: { started_at: string; finished_at?: string | null; status: string; stats?: RunStats | null } | null;
  counts: Record<string, number>;
  items: Item[];
  heldOut: Array<{ name: string; until: string; list: string; signalSummary: string | null }>;
  companies: Company[];
  error?: string;
};

const LIST: Record<string, string> = { open_role: "Open role", other_signal: "Other signal", no_signal: "No signal" };
const LIST_HINT: Record<string, string> = {
  open_role: "A senior ML or data role posted in the last 30 days",
  other_signal: "A repost or a burst of hiring, no placeable role yet",
  no_signal: "Nothing new this week",
};
const STATUS: Record<Status, string> = { pending: "To review", approved: "Approved", sent_back: "Sent back", rewritten: "Your version" };
const INDUSTRY: Record<string, string> = { fintech: "Fintech", healthtech: "Healthtech", b2b_saas: "B2B SaaS", other: "Other" };
const ACTION: Record<string, string> = { approve: "Approved", send_back: "Sent back", rewrite: "Rewrote" };
const FILTERS: Array<{ key: "all" | Status; label: string }> = [
  { key: "all", label: "All" },
  { key: "pending", label: "To review" },
  { key: "approved", label: "Approved" },
  { key: "sent_back", label: "Sent back" },
  { key: "rewritten", label: "Your version" },
];
const DAY = 24 * 60 * 60 * 1000;

function fmtDate(s: string | null | undefined, withTime = false): string {
  if (!s) return "";
  const d = new Date(s.length === 10 ? `${s}T12:00:00Z` : s);
  return d.toLocaleString("en-GB", withTime ? { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" } : { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
}

function readName(): string {
  try {
    return localStorage.getItem("reviewer-name") ?? "";
  } catch {
    return "";
  }
}

/** A steady colour per company, so the same badge shows every week. */
function hue(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function ago(date: string | null, now: number): { label: string; tone: "fresh" | "warm" | "old" } | null {
  if (!date) return null;
  const days = Math.max(0, Math.floor((now - Date.parse(`${date}T00:00:00Z`)) / DAY));
  const label = days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
  return { label, tone: days <= 7 ? "fresh" : days <= 14 ? "warm" : "old" };
}

/**
 * A ready-made web search for the hiring manager, opened by the reviewer in a new tab.
 * Nothing is fetched or scraped by the app: a person clicks, reads and decides.
 */
function findUrl(company: string, title: string, linkedin: boolean): string {
  const titles = title
    .split(/\s+or\s+/i)
    .flatMap((t) => (/^cto$/i.test(t.trim()) ? ["CTO", "Chief Technology Officer"] : /^vp engineering$/i.test(t.trim()) ? ["VP Engineering", "VP of Engineering"] : [t.trim()]))
    .map((t) => `"${t}"`)
    .join(" OR ");
  const q = `${linkedin ? "site:linkedin.com/in " : ""}"${company}" (${titles})`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

function Tick() {
  return (
    <svg className="tick" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Lock() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" className="lock">
      <path d="M4.5 7V5a3.5 3.5 0 017 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <rect x="3" y="7" width="10" height="7" rx="1.6" fill="currentColor" />
    </svg>
  );
}

/** Counts up to the value once on load (straight to it when motion is reduced). */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const dur = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = dur === 0 ? 1 : Math.min(1, (t - t0) / dur);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown}</>;
}

/** Copies text for pasting into LinkedIn. Falls back to a hidden text box where the clipboard API is blocked. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  }
  return (
    <button className="ghost copy" onClick={copy} aria-live="polite">
      {done ? "Copied ✓" : label}
    </button>
  );
}

function Skeleton() {
  return (
    <main className="wrap" aria-busy="true">
      <header className="bar">
        <div className="sk sk-title" />
      </header>
      <div className="stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="sk sk-stat" />
        ))}
      </div>
      <div className="grid">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="sk sk-card" />
        ))}
      </div>
      <p className="sr-only">Loading Monday&apos;s list…</p>
    </main>
  );
}

export default function ReviewBoard() {
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(0);
  // Read once on the client; the input only renders after data loads, so there is no hydration mismatch.
  const [name, setName] = useState(() => (typeof window === "undefined" ? "" : readName()));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [query, setQuery] = useState("");
  const [listFilter, setListFilter] = useState("all");

  // Bump `version` to reload; the fetch lives in the effect and sets state only in its callbacks.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    fetch("/api/review", { cache: "no-store" })
      .then((res) => res.json() as Promise<Data>)
      .then((json) => {
        if (!alive) return;
        if (json.error) setLoadError(json.error);
        else {
          setNow(Date.now());
          setData(json);
        }
      })
      .catch((e) => alive && setLoadError(String(e)));
    return () => {
      alive = false;
    };
  }, [version]);

  const saveName = (v: string) => {
    setName(v);
    try {
      localStorage.setItem("reviewer-name", v);
    } catch {
      /* private mode: keep it in memory only */
    }
  };

  if (loadError)
    return (
      <main className="wrap">
        <p className="error pad">Could not load the list: {loadError}</p>
      </main>
    );
  if (!data) return <Skeleton />;

  const total = data.items.length;
  const reviewed = data.items.filter((i) => i.status !== "pending").length;
  const pct = total ? Math.round((reviewed / total) * 100) : 0;
  const countFor = (k: "all" | Status) => (k === "all" ? total : data.items.filter((i) => i.status === k).length);
  const visible = data.items.filter((i) => filter === "all" || i.status === filter);
  // A list count covers every company with that signal. Only those that also pass Alex's rules get a card.
  const splitFor = (k: string) => {
    const inList = data.companies.filter((c) => c.list === k);
    const cards = data.items.filter((i) => i.list === k).length;
    const out = inList.length - cards;
    return out > 0 ? `${cards} on your list below · ${out} held out, outside your rules` : `${cards} on your list below`;
  };
  const q = query.trim().toLowerCase();
  const rows = data.companies.filter((c) => (listFilter === "all" || c.list === listFilter) && (!q || c.name.toLowerCase().includes(q) || (c.city ?? "").toLowerCase().includes(q)));

  return (
    <main className="wrap">
      <header className="bar">
        <div className="brand">
          <span className="logo" aria-hidden="true">N</span>
          <div>
            <h1>{data.agency} · Monday list</h1>
            <p className="sub">
              Week of {fmtDate(data.weekOf)} · pilot week {data.week}
              {data.lastRun ? ` · last run ${fmtDate(data.lastRun.started_at, true)}` : " · no run yet"}
            </p>
          </div>
        </div>
        <label className="who">
          <span>Reviewing as</span>
          <input value={name} onChange={(e) => saveName(e.target.value)} placeholder="Your name" maxLength={80} />
        </label>
      </header>

      <section className="stats" aria-label="This week">
        {(["open_role", "other_signal", "no_signal"] as const).map((k) => (
          <div key={k} className={`stat ${k}`}>
            <span className="num">
              <CountUp value={data.counts[k] ?? 0} />
            </span>
            <span className="lbl">{LIST[k]}</span>
            <span className="hint">{LIST_HINT[k]}</span>
            {k !== "no_signal" && <span className="split">{splitFor(k)}</span>}
          </div>
        ))}
        <div className="stat progress">
          <span className="num">
            <CountUp value={reviewed} />
            <small> of {total}</small>
          </span>
          <span className="lbl">Reviewed</span>
          <div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={reviewed} aria-label="Reviewed">
            <div className="fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </section>

      <RunPanel lastRun={data.lastRun} onDone={load} />

      <nav className="tabs" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button key={f.key} className={`tab ${filter === f.key ? "on" : ""}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label} <span className="n">{countFor(f.key)}</span>
          </button>
        ))}
      </nav>

      {visible.length === 0 && <p className="empty">{total === 0 ? "No list yet. The weekly run fills this page every Monday at 06:00." : "Nothing in this view."}</p>}

      {(["open_role", "other_signal"] as const).map((list) => {
        const items = visible.filter((i) => i.list === list);
        if (!items.length) return null;
        return (
          <section key={list}>
            <h2>
              <span className={`dot ${list}`} /> {LIST[list]} <span className="n">{items.length}</span>
            </h2>
            <div className="grid">
              {items.map((item, i) => (
                <Card key={item.id} item={item} name={name} now={now} delay={Math.min(i, 12) * 45} onDone={load} />
              ))}
            </div>
          </section>
        );
      })}

      {data.heldOut.length > 0 && (
        <section>
          <h2>
            <Lock /> Held out: protected clients <span className="n">{data.heldOut.length}</span>
          </h2>
          <div className="held">
            {data.heldOut.map((h) => (
              <div key={h.name} className="heldcard">
                <strong>{h.name}</strong>
                <span>Off limits until {fmtDate(h.until)}, 12 months after the last fee.</span>
                <span className="muted">{h.signalSummary ? `Signal held back: ${h.signalSummary}.` : "No signal this week."}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <details className="all">
        <summary>
          All {data.companies.length} companies by list
        </summary>
        <div className="tools">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a company or city" aria-label="Search companies" />
          <select value={listFilter} onChange={(e) => setListFilter(e.target.value)} aria-label="Filter by list">
            <option value="all">All lists</option>
            {Object.entries(LIST).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <span className="muted small">{rows.length} shown</span>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>List</th>
                <th>Signal</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.name}>
                  <td>
                    {c.protectedUntil && <Lock />} <strong>{c.name}</strong>
                    {c.city ? <span className="muted"> · {c.city}</span> : null}
                  </td>
                  <td>
                    <span className={`chip ${c.list}`}>{LIST[c.list]}</span>
                  </td>
                  <td>{c.signalSummary ?? "—"}</td>
                  <td className="muted">{[c.protectedUntil ? `protected until ${fmtDate(c.protectedUntil)}` : "", ...(c.icpFit ? [] : c.icpNotes.map((n) => `outside ICP: ${n}`))].filter(Boolean).join("; ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </main>
  );
}

/**
 * The weekly run: what the last one did, and a button to run it again now. A rerun is safe by design:
 * no duplicate ads, no second model charge for an ad already read, and no change to any decision.
 * The run key is asked for each time and kept only in memory, so the open page cannot be used to trigger runs.
 */
function RunPanel({ lastRun, onDone }: { lastRun: Data["lastRun"]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const st = lastRun?.stats ?? null;
  const secs = lastRun?.finished_at ? Math.max(1, Math.round((Date.parse(lastRun.finished_at) - Date.parse(lastRun.started_at)) / 1000)) : null;

  async function run() {
    if (!key.trim()) return;
    setBusy(true);
    setBad(false);
    setMsg("Reading the job boards. This takes up to a minute…");
    try {
      const res = await fetch("/api/run", { headers: { Authorization: `Bearer ${key.trim()}` }, cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setBad(true);
        setMsg("That run key is not right.");
      } else if (!res.ok) {
        setBad(true);
        setMsg(json.error ?? "The run failed. Nothing was changed.");
      } else {
        const s = json.stats ?? {};
        setMsg(`Done in ${json.seconds}s. ${s.added ?? 0} new ads, ${s.closed ?? 0} closed, ${s.cacheHits ?? 0} already read and not paid for again, ${s.modelCalls ?? 0} model calls, $${(s.costUsd ?? 0).toFixed(4)}. No decision was touched.`);
        setOpen(false);
        setKey("");
        onDone();
      }
    } catch {
      setBad(true);
      setMsg("Could not reach the server.");
    }
    setBusy(false);
  }

  return (
    <section className="runpanel" aria-label="Weekly run">
      <div className="runhead">
        <div>
          <span className="eyebrow">Safe weekly run</span>
          <p className="runline">
            {lastRun ? (
              <>
                Last run {fmtDate(lastRun.started_at, true)}
                {secs ? `, ${secs}s` : ""}. Runs by itself every Monday at 06:00.
              </>
            ) : (
              "No run yet. Runs by itself every Monday at 06:00."
            )}
          </p>
        </div>
        <button className="ghost" onClick={() => setOpen((v) => !v)} disabled={busy}>
          {busy ? "Running…" : "Run it again now"}
        </button>
      </div>
      {st && (
        <div className="runstats">
          <span>
            <strong>{st.boardsOk ?? 0}</strong> job boards read
          </span>
          <span>
            <strong>{st.added ?? 0}</strong> new ads
          </span>
          <span>
            <strong>{st.closed ?? 0}</strong> marked closed
          </span>
          <span>
            <strong>{(st.cacheHits ?? 0).toLocaleString("en-GB")}</strong> already read, not paid for again
          </span>
          <span>
            <strong>{st.modelCalls ?? 0}</strong> model {st.modelCalls === 1 ? "call" : "calls"}
          </span>
          <span>
            <strong>${(st.costUsd ?? 0).toFixed(4)}</strong> spent
          </span>
          {(st.boardErrors?.length ?? 0) > 0 && <span className="warn">{st.boardErrors!.length} board could not be read, its old data was kept</span>}
        </div>
      )}
      <div className={`panel ${open ? "open" : ""}`} inert={!open}>
        <div>
          <form
            className="runform"
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Run key" aria-label="Run key" autoComplete="off" />
            <button type="submit" disabled={busy || !key.trim()}>
              {busy ? "Running…" : "Start the run"}
            </button>
            <span className="small muted">The key stops strangers starting runs. It is not saved.</span>
          </form>
        </div>
      </div>
      {msg && (
        <p className={`runmsg ${bad ? "error" : ""}`} role="status">
          {msg}
        </p>
      )}
      <p className="small muted">A rerun never creates duplicates, never pays twice for an ad it has read, and never changes a decision you made.</p>
    </section>
  );
}

function Card({ item, name, now, delay, onDone }: { item: Item; name: string; now: number; delay: number; onDone: () => void }) {
  const [mode, setMode] = useState<"none" | "send_back" | "rewrite">("none");
  const [comment, setComment] = useState("");
  const message = item.finalMessage ?? item.draftMessage;
  const [text, setText] = useState(message);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issues = mode === "rewrite" ? lintMessage(text) : [];

  async function decide(action: "approve" | "send_back" | "rewrite") {
    if (!name.trim()) {
      setError("Add your name at the top first, so the decision is recorded against it.");
      return;
    }
    setBusy(true);
    setError(null);
    const body = { action, reviewItemId: item.id, decidedBy: name.trim(), ...(action === "send_back" ? { comment } : {}), ...(action === "rewrite" ? { newMessage: text } : {}) };
    const res = await fetch("/api/decisions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(json.issues?.join(", ") ?? json.error ?? "Could not save");
      return;
    }
    setMode("none");
    setComment("");
    setFlash(true);
    onDone();
  }

  const c = item.company;
  const age = ago(item.signalDate, now);
  const tags = [c.city, INDUSTRY[c.industry] ?? c.industry, c.stage !== "unknown" ? `Series ${c.stage}` : null, c.headcount ? `~${c.headcount} staff` : null].filter(Boolean) as string[];
  return (
    <article className={`card ${item.status} ${flash ? "flash" : ""}`} style={{ animationDelay: `${delay}ms` }} onAnimationEnd={(e) => e.animationName === "flash" && setFlash(false)}>
      <div className="head">
        <span className="avatar" style={{ background: `hsl(${hue(c.name)} 52% 42%)` }} aria-hidden="true">
          {c.name.charAt(0).toUpperCase()}
        </span>
        <div className="who-co">
          <h3>
            <span className="rank">#{item.rank}</span> {c.name}
          </h3>
          <div className="tags">
            {tags.map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>
        </div>
        <span key={item.status} className={`status ${item.status}`}>
          {item.status === "approved" && <Tick />}
          {STATUS[item.status]}
        </span>
      </div>

      <div className="signal">
        <div className="signal-top">
          <span className="eyebrow">Signal</span>
          {age && (
            <span className={`age ${age.tone}`} title={fmtDate(item.signalDate)}>
              {age.label}
            </span>
          )}
          {item.sourceUrl && (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer">
              Open the job ad ↗
            </a>
          )}
        </div>
        <p>{item.signalSummary}</p>
        <p className="muted small">Why this rank: {item.scoreReason}</p>
      </div>

      <p className="contact">
        <span className="eyebrow">Contact</span> <strong>{item.contact.name ? `${item.contact.name}, ${item.contact.title}` : item.contact.title}</strong> <span className="muted">{item.contact.reason}</span>
        {item.contact.name && item.contact.source && (
          <>
            {" "}
            <a href={item.contact.source} target="_blank" rel="noreferrer">
              Source ↗
            </a>
          </>
        )}
      </p>
      {!item.contact.name && item.contact.title && (
        <div className="find">
          <a className="findbtn" href={findUrl(c.name, item.contact.title, false)} target="_blank" rel="noreferrer">
            Find this person ↗
          </a>
          <a href={findUrl(c.name, item.contact.title, true)} target="_blank" rel="noreferrer">
            Search LinkedIn profiles ↗
          </a>
        </div>
      )}

      {item.checkFirst.length > 0 && (
        <ul className="check">
          {item.checkFirst.map((cf) => (
            <li key={cf}>Check first: {cf}</li>
          ))}
        </ul>
      )}
      {item.changedSinceApproval && <p className="flag">The draft changed after you approved it. Your approved text is kept below; the new draft is in the history.</p>}

      <div className="note">
        <div className="note-top">
          <span className="eyebrow">Step 1 · connection request{item.finalMessage ? " · your version" : ""}</span>
          <span className={`count ${message.length > 300 ? "over" : ""}`}>{message.length}/300</span>
        </div>
        <p>{message}</p>
      </div>
      {item.followUp && (
        <div className="note step2">
          <div className="note-top">
            <span className="eyebrow">Step 2 · message, two days after they accept</span>
          </div>
          <p>{item.followUp}</p>
        </div>
      )}

      <div className={`panel ${mode === "rewrite" ? "open" : ""}`} inert={mode !== "rewrite"}>
        <div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} aria-label="Your version of the message" />
          <p className={`small ${text.length > 300 ? "error" : "muted"}`}>{text.length}/300 characters</p>
          {issues.length > 0 && <p className="small warn">Against the copy rules: {issues.join("; ")}.</p>}
        </div>
      </div>
      <div className={`panel ${mode === "send_back" ? "open" : ""}`} inert={mode !== "send_back"}>
        <div>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} placeholder="What should change?" aria-label="What should change?" />
        </div>
      </div>

      {(item.status === "approved" || item.status === "rewritten") && (
        <div className="next">
          <span className="eyebrow">What to do next</span>
          <ol>
            <li>
              <span>
                <strong>Today.</strong> Send the connection request on LinkedIn.
              </span>
              <CopyButton text={message} label="Copy step 1" />
            </li>
            {item.followUp && (
              <li>
                <span>
                  <strong>Two days after they accept.</strong> Send the message.
                </span>
                <CopyButton text={item.followUp} label="Copy step 2" />
              </li>
            )}
          </ol>
          <p className="small muted">Nothing is sent from this page. You paste and send it yourself.</p>
        </div>
      )}

      <div className="actions">
        {mode === "none" && (
          <>
            <button onClick={() => decide("approve")} disabled={busy || item.status === "approved"}>
              {item.status === "approved" ? "Approved" : busy ? "Saving…" : "Approve"}
            </button>
            <button className="ghost" onClick={() => setMode("send_back")} disabled={busy}>
              Send back
            </button>
            <button
              className="ghost"
              onClick={() => {
                setText(message);
                setMode("rewrite");
              }}
              disabled={busy}
            >
              Write your own
            </button>
          </>
        )}
        {mode === "send_back" && (
          <>
            <button onClick={() => decide("send_back")} disabled={busy || !comment.trim()}>
              {busy ? "Saving…" : "Send back with comment"}
            </button>
            <button className="ghost" onClick={() => setMode("none")}>
              Cancel
            </button>
          </>
        )}
        {mode === "rewrite" && (
          <>
            <button onClick={() => decide("rewrite")} disabled={busy || !text.trim()}>
              {busy ? "Saving…" : "Save my version"}
            </button>
            <button className="ghost" onClick={() => setMode("none")}>
              Cancel
            </button>
          </>
        )}
      </div>
      {error && <p className="error small">{error}</p>}

      {item.decisions.length > 0 && (
        <ul className="history">
          {item.decisions.map((d) => (
            <li key={d.decided_at + d.action}>
              {ACTION[d.action]} by {d.decided_by}, {fmtDate(d.decided_at, true)}
              {d.comment ? `: “${d.comment}”` : ""}
            </li>
          ))}
        </ul>
      )}
      {item.status !== "pending" && item.finalMessage === null && item.draftMessage !== message && <p className="small muted">Latest draft: {item.draftMessage}</p>}
    </article>
  );
}
