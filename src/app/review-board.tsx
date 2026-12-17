"use client";

import { useCallback, useEffect, useState } from "react";
import { lintMessage } from "@/lib/lint";

type Decision = { action: string; comment: string | null; new_message: string | null; decided_by: string; decided_at: string };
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
  finalMessage: string | null;
  status: "pending" | "approved" | "sent_back" | "rewritten";
  changedSinceApproval: boolean;
  decisions: Decision[];
};
type Company = { name: string; city: string | null; list: string; icpFit: boolean; icpNotes: string[]; protectedUntil: string | null; signalSummary: string | null; signalDate: string | null };
type Data = {
  agency: string;
  weekOf: string;
  week: number;
  lastRun: { started_at: string; status: string } | null;
  counts: Record<string, number>;
  items: Item[];
  heldOut: Array<{ name: string; until: string; list: string; signalSummary: string | null }>;
  companies: Company[];
  error?: string;
};

const LIST: Record<string, string> = { open_role: "Open role", other_signal: "Other signal", no_signal: "No signal" };
const STATUS: Record<string, string> = { pending: "To review", approved: "Approved", sent_back: "Sent back", rewritten: "Your version" };
const INDUSTRY: Record<string, string> = { fintech: "Fintech", healthtech: "Healthtech", b2b_saas: "B2B SaaS", other: "Other" };
const ACTION: Record<string, string> = { approve: "Approved", send_back: "Sent back", rewrite: "Rewrote" };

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

export default function ReviewBoard() {
  const [data, setData] = useState<Data | null>(null);
  // Read once on the client; the input only renders after data loads, so there is no hydration mismatch.
  const [name, setName] = useState(() => (typeof window === "undefined" ? "" : readName()));
  const [loadError, setLoadError] = useState<string | null>(null);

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
        else setData(json);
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

  if (loadError) return <main className="wrap"><p className="error">Could not load the list: {loadError}</p></main>;
  if (!data) return <main className="wrap"><p className="muted">Loading Monday&apos;s list…</p></main>;

  const reviewed = data.items.filter((i) => i.status !== "pending").length;
  return (
    <main className="wrap">
      <header className="top">
        <div>
          <h1>{data.agency}: Monday list</h1>
          <p className="muted">
            Week of {fmtDate(data.weekOf)} · pilot week {data.week} · {data.items.length} to review, {reviewed} done
            {data.lastRun ? ` · last run ${fmtDate(data.lastRun.started_at, true)} (${data.lastRun.status})` : ""}
          </p>
        </div>
        <label className="who">
          Reviewing as
          <input value={name} onChange={(e) => saveName(e.target.value)} placeholder="Your name" maxLength={80} />
        </label>
      </header>

      <p className="counts">
        {Object.entries(LIST).map(([k, v]) => (
          <span key={k} className={`pill ${k}`}>
            {v}: {data.counts[k] ?? 0}
          </span>
        ))}
      </p>

      {(["open_role", "other_signal"] as const).map((list) => {
        const items = data.items.filter((i) => i.list === list);
        if (!items.length) return null;
        return (
          <section key={list}>
            <h2>{LIST[list]}</h2>
            {items.map((item) => (
              <Card key={item.id} item={item} name={name} onDone={load} />
            ))}
          </section>
        );
      })}

      {data.heldOut.length > 0 && (
        <section>
          <h2>Held out: protected clients</h2>
          <ul className="plain">
            {data.heldOut.map((h) => (
              <li key={h.name}>
                <strong>{h.name}</strong>: off limits until {fmtDate(h.until)} (12 months after the last fee). {h.signalSummary ? `Signal held back: ${h.signalSummary}.` : "No signal this week."}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="all">
        <summary>All {data.companies.length} companies by list</summary>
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
            {data.companies.map((c) => (
              <tr key={c.name}>
                <td>{c.name}</td>
                <td>{LIST[c.list]}</td>
                <td>{c.signalSummary ?? "—"}</td>
                <td className="muted">{[c.protectedUntil ? `protected until ${fmtDate(c.protectedUntil)}` : "", ...(c.icpFit ? [] : c.icpNotes.map((n) => `outside ICP: ${n}`))].filter(Boolean).join("; ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </main>
  );
}

function Card({ item, name, onDone }: { item: Item; name: string; onDone: () => void }) {
  const [mode, setMode] = useState<"none" | "send_back" | "rewrite">("none");
  const [comment, setComment] = useState("");
  const message = item.finalMessage ?? item.draftMessage;
  const [text, setText] = useState(message);
  const [busy, setBusy] = useState(false);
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
    onDone();
  }

  const c = item.company;
  return (
    <article className={`card ${item.status}`}>
      <div className="row">
        <h3>
          <span className="rank">#{item.rank}</span> {c.name}
        </h3>
        <span className={`status ${item.status}`}>{STATUS[item.status]}</span>
      </div>
      <p className="meta">{[c.city, INDUSTRY[c.industry] ?? c.industry, c.stage !== "unknown" ? `Series ${c.stage}` : null, c.headcount ? `~${c.headcount} staff` : null].filter(Boolean).join(" · ")}</p>

      <p>
        <strong>Signal:</strong> {item.signalSummary}
        {item.signalDate ? ` (${fmtDate(item.signalDate)})` : ""}
        {item.sourceUrl ? (
          <>
            {" "}
            <a href={item.sourceUrl} target="_blank" rel="noreferrer">
              source
            </a>
          </>
        ) : null}
      </p>
      <p className="muted small">Why this rank: {item.scoreReason}</p>
      <p>
        <strong>Contact:</strong> {item.contact.name ? `${item.contact.name}, ${item.contact.title}` : item.contact.title}. <span className="muted">{item.contact.reason}</span>
      </p>
      {item.checkFirst.length > 0 && (
        <ul className="check">
          {item.checkFirst.map((cf) => (
            <li key={cf}>Check first: {cf}</li>
          ))}
        </ul>
      )}
      {item.changedSinceApproval && <p className="flag">The draft changed after you approved it. Your approved text is kept below; the new draft is in the history.</p>}

      {mode === "rewrite" ? (
        <div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} />
          <p className={`small ${text.length > 300 ? "error" : "muted"}`}>{text.length}/300 characters (LinkedIn note)</p>
          {issues.length > 0 && <p className="small warn">Against the copy rules: {issues.join("; ")}.</p>}
        </div>
      ) : (
        <blockquote>{message}</blockquote>
      )}

      {mode === "send_back" && <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} placeholder="What should change?" />}

      <div className="actions">
        {mode === "none" && (
          <>
            <button onClick={() => decide("approve")} disabled={busy || item.status === "approved"}>
              Approve
            </button>
            <button className="ghost" onClick={() => setMode("send_back")} disabled={busy}>
              Send back
            </button>
            <button className="ghost" onClick={() => { setText(message); setMode("rewrite"); }} disabled={busy}>
              Write your own
            </button>
          </>
        )}
        {mode === "send_back" && (
          <>
            <button onClick={() => decide("send_back")} disabled={busy || !comment.trim()}>
              Send back with comment
            </button>
            <button className="ghost" onClick={() => setMode("none")}>Cancel</button>
          </>
        )}
        {mode === "rewrite" && (
          <>
            <button onClick={() => decide("rewrite")} disabled={busy || !text.trim()}>
              Save my version
            </button>
            <button className="ghost" onClick={() => setMode("none")}>Cancel</button>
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
