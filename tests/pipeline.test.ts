import { describe, expect, it } from "vitest";
import { assessCompany, topN } from "@/lib/assess";
import { draftFollowUp, draftMessage } from "@/lib/copy";
import { lintMessage } from "@/lib/lint";
import { mergeBoard } from "@/lib/merge";
import { detectSignals, effectivePlaceable } from "@/lib/signals";
import type { Company, Posting } from "@/lib/types";
import type { RawPosting } from "@/lib/ats/common";

const RUN = new Date("2026-12-17T07:00:00Z");
const WEEK = 3;

const company = (over: Partial<Company> = {}): Company => ({ id: "c1", name: "Acme", ats: "ashby", atsToken: "acme", industry: "fintech", stage: "B", headcount: 120, hqCity: "London", country: "UK", ...over });

let n = 0;
const posting = (over: Partial<Posting> = {}): Posting => ({
  id: `p${++n}`,
  companyId: "c1",
  atsJobId: `j${n}`,
  title: "Senior Machine Learning Engineer",
  titleNorm: "senior machine learning engineer",
  location: "London",
  url: `https://jobs.example.com/${n}`,
  snippet: "",
  managerHint: null,
  noAgency: null,
  postedAt: "2026-12-07",
  firstPostedAt: "2026-12-07",
  firstSeen: "2026-12-10T00:00:00Z",
  lastSeen: "2026-12-17T00:00:00Z",
  closedAt: null,
  reopenedAt: null,
  status: "open",
  function: "ml",
  level: "senior",
  placeable: true,
  classifyReason: null,
  ...over,
});

const ctx = { runDate: RUN, week: WEEK, protectedClients: [{ name: "Orbit Freight", lastFeeDate: "2026-03-01" }], contacts: [] };

describe("signals", () => {
  it("a fresh senior ML role in London is an open-role signal", () => {
    const s = detectSignals(company(), [posting()], RUN, WEEK);
    expect(s.map((x) => x.type)).toEqual(["open_role"]);
  });

  it("a role older than 30 days is not", () => {
    expect(detectSignals(company(), [posting({ postedAt: "2026-11-10", firstPostedAt: "2026-11-10" })], RUN, WEEK)).toEqual([]);
  });

  it("a republished role 21+ days after its first post is a repost", () => {
    const s = detectSignals(company(), [posting({ postedAt: "2026-12-09", firstPostedAt: "2026-10-01" })], RUN, WEEK);
    expect(s.map((x) => x.type)).toContain("repost");
  });

  it("the same title posted again under a new id 21+ days later is a repost", () => {
    // Taken down in October (last seen open then), posted again under a new id in December.
    const old = posting({ status: "closed", postedAt: "2026-09-20", firstPostedAt: "2026-09-20", lastSeen: "2026-10-20T00:00:00Z", closedAt: "2026-10-27T00:00:00Z" });
    const again = posting({ postedAt: "2026-12-04", firstPostedAt: "2026-12-04" });
    expect(detectSignals(company(), [old, again], RUN, WEEK).map((x) => x.type)).toContain("repost");
  });

  it("a reposted Head of role is not a signal: Head of roles are retained work, outside the pilot", () => {
    const head = { title: "Head of Machine Learning", titleNorm: "head of machine learning", level: "manager_or_above" as const, placeable: false };
    const old = posting({ ...head, status: "closed", postedAt: "2026-10-28", firstPostedAt: "2026-10-28" });
    const again = posting({ ...head, postedAt: "2026-12-01", firstPostedAt: "2026-12-01" });
    expect(detectSignals(company(), [old, again], RUN, WEEK)).toEqual([]);
  });

  it("10 days apart is not a repost", () => {
    const a = posting({ status: "closed", postedAt: "2026-11-27", firstPostedAt: "2026-11-27", lastSeen: "2026-12-01T00:00:00Z" });
    const b = posting({ postedAt: "2026-12-07", firstPostedAt: "2026-12-07" });
    expect(detectSignals(company(), [a, b], RUN, WEEK).map((x) => x.type)).not.toContain("repost");
  });

  it("4 ML engineering roles in Alex's places within 30 days is a volume signal", () => {
    const team = ["ML Engineer", "ML Engineer, Search", "ML Engineer, Ranking", "MLOps Engineer"].map((t, i) =>
      posting({ title: t, titleNorm: t.toLowerCase(), function: "ml", level: "mid", placeable: false, postedAt: `2026-12-0${i + 2}`, firstPostedAt: `2026-12-0${i + 2}` }),
    );
    const s = detectSignals(company(), team, RUN, WEEK);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ type: "volume", count: 4, label: "ML engineering" });
  });

  it("4 general engineering roles are not a signal: Alex only places ML and data engineers", () => {
    const eng = ["Backend Engineer", "Frontend Engineer", "Product Engineer", "Platform Engineer"].map((t, i) =>
      posting({ title: t, titleNorm: t.toLowerCase(), function: "software", level: "senior", placeable: false, postedAt: `2026-12-0${i + 2}`, firstPostedAt: `2026-12-0${i + 2}` }),
    );
    expect(detectSignals(company(), eng, RUN, WEEK)).toEqual([]);
  });

  it("a Data Engineer only counts when an ML role is also open", () => {
    const de = posting({ title: "Senior Data Engineer", titleNorm: "senior data engineer", function: "data" });
    expect(effectivePlaceable([de])).toHaveLength(0);
    const ml = posting({ title: "ML Engineer", titleNorm: "ml engineer", level: "mid", placeable: false });
    expect(effectivePlaceable([de, ml])).toHaveLength(1);
  });

  it("New York roles wait for week 3", () => {
    const ny = posting({ location: "New York, NY" });
    expect(detectSignals(company({ hqCity: "New York" }), [ny], RUN, 2)).toEqual([]);
    expect(detectSignals(company({ hqCity: "New York" }), [ny], RUN, 3).map((x) => x.type)).toEqual(["open_role"]);
  });
});

describe("lists, protection and the top 20", () => {
  it("puts a company with a fresh placeable role on the open-role list with a message", () => {
    const a = assessCompany(company(), [posting()], ctx);
    expect(a.list).toBe("open_role");
    expect(a.message).toBeTruthy();
  });

  it("holds out a protected client whatever its signal", () => {
    const a = assessCompany(company({ name: "Orbit Freight" }), [posting()], ctx);
    expect(a.protectedUntil).toBe("2027-03-01");
    expect(topN([a])).toHaveLength(0);
  });

  it("keeps companies outside the ICP out of the top 20", () => {
    const big = assessCompany(company({ id: "c2", name: "BigCo", headcount: 3000 }), [posting({ companyId: "c2" })], ctx);
    const seed = assessCompany(company({ id: "c3", name: "SeedCo", stage: "seed" }), [posting({ companyId: "c3" })], ctx);
    expect(big.icpFit).toBe(false);
    expect(seed.icpFit).toBe(false);
    expect(topN([big, seed])).toHaveLength(0);
  });

  it("orders open roles before other signals", () => {
    const open = assessCompany(company({ id: "a", name: "OpenCo" }), [posting({ companyId: "a" })], ctx);
    const vol = assessCompany(
      company({ id: "b", name: "VolCo" }),
      ["Search", "Ranking", "Fraud", "Pricing"].map((t, i) => posting({ companyId: "b", title: `ML Engineer, ${t}`, titleNorm: `ml engineer ${t.toLowerCase()}`, level: "mid", placeable: false, postedAt: `2026-12-1${i}`, firstPostedAt: `2026-12-1${i}` })),
      ctx,
    );
    expect(vol.list).toBe("other_signal");
    expect(topN([vol, open]).map((a) => a.company.name)).toEqual(["OpenCo", "VolCo"]);
  });

  it("never picks the talent team as the contact", () => {
    const a = assessCompany(company({ name: "Acme" }), [posting()], { ...ctx, contacts: [{ company: "Acme", name: "Tia Lane", title: "Head of Talent", source: "x" }] });
    expect(a.contact?.name).toBeNull();
    expect(a.contact?.title).toBe("Head of Data or VP Engineering");
  });

  it("names the CTO at companies under 100 staff", () => {
    const a = assessCompany(company({ headcount: 56 }), [posting()], ctx);
    expect(a.contact?.title).toBe("CTO");
  });
});

describe("first messages follow the Part A copy rules", () => {
  const c = company({ name: "Reflexivity" });
  const contact = { name: "Armenak Mayalian", title: "CTO", reason: "", source: null };
  it("opens on the signal, signs off Alex, stays under 300 characters", () => {
    const s = detectSignals(c, [posting({ title: "Applied ML Engineer, Knowledge Graph - London" })], RUN, WEEK);
    const m = draftMessage(c, contact, s);
    expect(m.startsWith("Armenak, Reflexivity posted a Applied ML Engineer, Knowledge Graph role")).toBe(false);
    expect(m).toMatch(/^Armenak, Reflexivity posted an? /);
    expect(m.endsWith("Alex")).toBe(true);
    expect(lintMessage(m)).toEqual([]);
  });
  it("a repost message gives the month the role first went up, not the month of the new post", () => {
    const old = posting({ status: "closed", postedAt: "2026-02-20", firstPostedAt: "2026-02-20", lastSeen: "2026-03-01T00:00:00Z" });
    const again = posting({ postedAt: "2026-12-07", firstPostedAt: "2026-12-07" });
    const m = draftMessage(c, null, detectSignals(c, [old, again], RUN, WEEK));
    expect(m).toContain("Reflexivity put the Senior ML Engineer role in London back up on 7 December, after first posting it in February.");
  });
  it("never calls a data role an ML role, and leads with the ML role", () => {
    const ml = posting({ title: "Senior ML Engineer", titleNorm: "senior ml engineer", postedAt: "2026-12-05", firstPostedAt: "2026-12-05" });
    const de = posting({ title: "Senior Data Engineer", titleNorm: "senior data engineer", function: "data", postedAt: "2026-12-15", firstPostedAt: "2026-12-15" });
    const m = draftMessage(c, null, detectSignals(c, [ml, de], RUN, WEEK));
    expect(m).toContain("Reflexivity has 2 ML and data engineering roles open in London, and the Senior ML Engineer role went up on 5 December.");
  });
  it("never puts a remote role in a city it isn't in", () => {
    const ny = company({ name: "Grow", hqCity: "New York", industry: "healthtech" });
    const remote = posting({ title: "Machine Learning Engineer", titleNorm: "machine learning engineer", location: "Remote" });
    const m = draftMessage(ny, null, detectSignals(ny, [remote], RUN, WEEK));
    expect(m).toContain("Grow posted a remote ML Engineer role on 7 December.");
    expect(m).not.toContain("New York");
    expect(lintMessage(m)).toEqual([]);
  });
  it("step 1 asks to connect; step 2 opens on a fact, states the terms and asks for the call", () => {
    const old = posting({ status: "closed", postedAt: "2026-02-20", firstPostedAt: "2026-02-20", lastSeen: "2026-03-01T00:00:00Z" });
    const again = posting({ postedAt: "2026-12-07", firstPostedAt: "2026-12-07" });
    const signals = detectSignals(c, [old, again], RUN, WEEK);
    const who = { name: "Sam Lee", title: "CTO", reason: "", source: null };
    expect(draftMessage(c, who, signals)).toMatch(/^Sam, .* Open to connecting\? Alex$/);
    const step2 = draftFollowUp(c, who, signals);
    expect(step2).toContain("first went up in February and is open again.");
    expect(step2).toMatch(/on a contingent fee\. Would 15 minutes this week be useful\? Alex$/);
    expect(lintMessage(step2, null)).toEqual([]);
  });
  it("the linter catches banned openers, promises and length", () => {
    expect(lintMessage("Hi Sam, I hope this finds you well. Alex")).not.toEqual([]);
    expect(lintMessage("I came across your profile. Alex")).not.toEqual([]);
    expect(lintMessage("We guarantee interviews this week. Alex")).not.toEqual([]);
    expect(lintMessage(`${"x".repeat(301)} Alex`)).not.toEqual([]);
    expect(lintMessage("Sam, Acme posted a Senior ML Engineer role in London on 7 December. Worth a short chat? Alex")).toEqual([]);
  });
});

describe("weekly runs are safe to repeat", () => {
  const ids = { agencyId: "a", companyId: "c1", ats: "ashby" as const };
  const raw = (id: string, postedAt = "2026-12-07"): RawPosting => ({ atsJobId: id, title: "Senior ML Engineer", location: "London", url: null, postedAt, department: null, snippet: "", managerHint: null, noAgency: null });

  it("the same board twice gives the same rows and closes nothing", () => {
    const first = mergeBoard([raw("1"), raw("2")], [], ids, "2026-12-17T07:00:00Z");
    expect(first.stats.added).toBe(2);
    const existing = first.upserts.map((u, i) => ({ id: `row${i}`, ats_job_id: u.ats_job_id, status: "open" as const, posted_at: u.posted_at, first_posted_at: u.first_posted_at, reopened_at: null }));
    const second = mergeBoard([raw("1"), raw("2")], existing, ids, "2026-12-17T08:00:00Z");
    expect(second.stats).toMatchObject({ added: 0, updated: 2, closed: 0, reopened: 0 });
  });

  it("closes a posting the board no longer lists, and marks it reopened if it comes back", () => {
    const existing = [{ id: "r1", ats_job_id: "1", status: "open" as const, posted_at: "2026-10-01", first_posted_at: "2026-10-01", reopened_at: null }];
    expect(mergeBoard([], existing, ids, "2026-12-01T00:00:00Z").closeIds).toEqual(["r1"]);
    const back = mergeBoard([raw("1", "2026-12-09")], [{ ...existing[0], status: "closed" as const }], ids, "2026-12-17T07:00:00Z");
    expect(back.stats.reopened).toBe(1);
    expect(back.upserts[0].reopened_at).toBe("2026-12-17T07:00:00Z");
    expect(back.upserts[0].first_posted_at).toBe("2026-10-01"); // the earliest date is kept: this is how a repost shows
  });

  it("ignores a job a board lists twice", () => {
    expect(mergeBoard([raw("1"), raw("1")], [], ids, "2026-12-17T07:00:00Z").upserts).toHaveLength(1);
  });
});
