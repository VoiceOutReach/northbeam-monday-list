/**
 * The review pass of 21 December 2026: every card was read next to its job ad. Each test below is one thing
 * the ads showed, named after the card it caught, so the same mistake cannot come back next week.
 */
import { describe, expect, it } from "vitest";
import { managerHintFrom, noAgencyFrom } from "@/lib/ats/common";
import { assessCompany, topN } from "@/lib/assess";
import { levelOnlyFromMts, placeableByCode, roleTypeOk } from "@/lib/classify";
import { titleFromHint } from "@/lib/contacts";
import { draftFollowUp, draftMessage, shortRole } from "@/lib/copy";
import { lintMessage } from "@/lib/lint";
import { detectSignals } from "@/lib/signals";
import type { Company, CuratedContact, Posting } from "@/lib/types";

const RUN = new Date("2026-12-21T07:00:00Z");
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
  postedAt: "2026-12-09",
  firstPostedAt: "2026-12-09",
  firstSeen: "2026-12-10T00:00:00Z",
  lastSeen: "2026-12-21T00:00:00Z",
  closedAt: null,
  reopenedAt: null,
  status: "open",
  function: "ml",
  level: "senior",
  placeable: true,
  classifyReason: null,
  ...over,
});

const ctx = (contacts: CuratedContact[] = []) => ({ runDate: RUN, week: WEEK, protectedClients: [], contacts });

describe("ads that turn agencies away hold the company out (Reflexivity, Relation)", () => {
  it("finds the refusal in the whole ad, including a bare line in a list", () => {
    expect(noAgencyFrom("Equity included\nTwo openings: London (office attendance mandatory)\nNo agency candidates\nSalary Range £90,000 to £160,000")).toBe("No agency candidates");
    expect(noAgencyFrom("Recruitment Agencies\nPlease note that Relation does not accept unsolicited resumes from agencies. Relation will not be liable for any fees.")).toContain(
      "does not accept unsolicited resumes from agencies",
    );
    expect(noAgencyFrom("We are not working with recruitment agencies on this role.")).toBeTruthy();
  });

  it("does not mistake agency the trait, a scam warning or a product pitch for a refusal", () => {
    expect(noAgencyFrom("To succeed here, you need extreme speed, agency, and flexibility.")).toBeNull();
    expect(noAgencyFrom("Autonomous ownership: high agency, high ownership.")).toBeNull();
    expect(noAgencyFrom("If you have been contacted by someone claiming to be a Garner recruiter, please report it. Our recruiters use getgarner.com.")).toBeNull();
    expect(noAgencyFrom("Our customers pay no agency fees.")).toBeNull();
  });

  it("an open ad with a refusal keeps the company off the list, with the reason", () => {
    const a = assessCompany(company({ name: "Reflexivity" }), [posting({ noAgency: "No agency candidates" })], ctx());
    expect(a.icpFit).toBe(false);
    expect(a.icpNotes.join(" ")).toContain("no agencies");
    expect(topN([a])).toHaveLength(0);
  });
});

describe("only roles Alex places pass, whatever the model said (PhysicsX, hyperexponential, Nourish, Encord, Rillet)", () => {
  it("scientists, model developers, solutions and architect roles are out", () => {
    for (const [t, fn] of [
      ["Senior Research Scientist", "ml"],
      ["Senior Model Developer", "ml"],
      ["Lead Data Scientist", "data"],
      ["Lead Machine Learning Scientist, Customer Operations", "ml"],
      ["Data Science Lead (CV + ML)", "ml"],
      ["Applied AI Architect", "ml"],
      ["Forward Deployed Engineer - ML", "ml"],
      ["Solution Engineer ML/AI", "ml"],
    ] as const)
      expect(roleTypeOk(t, fn), t).toBe(false);
  });

  it("a software or systems engineer is not a data engineer because the work touches data", () => {
    expect(roleTypeOk("Senior Software Engineer, Data Orchestration Engine", "data")).toBe(false);
    expect(roleTypeOk("Senior Engineer, High Performance Data Systems", "data")).toBe(false);
  });

  it("ML engineers, ML platform and infrastructure, applied AI and data engineers pass", () => {
    for (const [t, fn] of [
      ["Senior Staff Machine Learning Engineer - Pricing", "ml"],
      ["Senior ML Infrastructure Engineer", "ml"],
      ["Senior Machine Learning Operations Engineer", "ml"],
      ["Staff Applied AI Engineer, Agent Platform", "ml"],
      ["Senior Research Machine Learning Engineer", "ml"],
      ["Senior Data Engineer", "data"],
      ["Staff Engineer, Data Platform", "data"],
    ] as const)
      expect(roleTypeOk(t, fn), t).toBe(true);
  });

  it("a stored model answer is re-checked, so last week's wrong yes cannot reach this week's list", () => {
    const scientist = posting({ title: "Senior Research Scientist", titleNorm: "senior research scientist", location: "New York, USA" });
    expect(detectSignals(company({ name: "PhysicsX" }), [scientist], RUN, WEEK)).toEqual([]);
  });
});

describe("Member of Technical Staff is a flat title, not a staff level (Liquid AI)", () => {
  it("needs a level from somewhere else to count", () => {
    expect(levelOnlyFromMts("Member of Technical Staff - Applied ML, Audio")).toBe(true);
    expect(placeableByCode({ title: "Member of Technical Staff - Applied ML, Audio", function: "ml", level: "staff", placeable: true })).toBe(false);
    expect(levelOnlyFromMts("Senior Member of Technical Staff, ML Systems")).toBe(false);
  });
});

describe("other signal counts only ML and data engineering roles in Alex's places (Modal, Cohere Health, incident.io, Lawhive, Rho, Lightning AI, Kaluza)", () => {
  const four = (titles: string[], over: Partial<Posting>) =>
    titles.map((t, i) => posting({ title: t, titleNorm: t.toLowerCase(), level: "mid", placeable: false, postedAt: `2026-12-0${i + 2}`, firstPostedAt: `2026-12-0${i + 2}`, ...over }));

  it("solutions, security, platform and architect roles do not add up to a signal", () => {
    const roles = [
      ...four(["Senior Solutions Engineer", "Senior Platform Engineer"], { function: "software" }),
      ...four(["Staff Security Engineer"], { function: "software", location: "Belgrade, Serbia" }),
      ...four(["Applied AI Architect"], { function: "ml" }),
    ];
    expect(detectSignals(company(), roles, RUN, WEEK)).toEqual([]);
  });

  it("ML roles in a city Alex does not work in do not count", () => {
    const hyderabad = four(["ML Engineer, Search", "ML Engineer, Ranking", "ML Engineer, Risk", "MLOps Engineer"], { location: "Hyderabad, India" });
    expect(detectSignals(company(), hyderabad, RUN, WEEK)).toEqual([]);
  });
});

describe("reposts and roles in two cities (PhysicsX, Reflexivity)", () => {
  const title = { title: "Senior ML Engineer", titleNorm: "senior ml engineer" };

  it("a second opening in another city, while the first is still up, is not a repost", () => {
    const london = posting({ ...title, postedAt: "2026-04-27", firstPostedAt: "2026-04-27" });
    const newYork = posting({ ...title, location: "New York, USA", postedAt: "2026-12-03", firstPostedAt: "2026-12-03" });
    expect(detectSignals(company(), [london, newYork], RUN, WEEK).map((s) => s.type)).toEqual(["open_role"]);
  });

  it("the same role in the same place, taken down and put back up, is a repost", () => {
    const old = posting({ ...title, status: "closed", postedAt: "2026-11-09", firstPostedAt: "2026-11-09", lastSeen: "2026-11-20T00:00:00Z", closedAt: "2026-11-23T00:00:00Z" });
    const again = posting({ ...title, postedAt: "2026-12-02", firstPostedAt: "2026-12-02" });
    expect(detectSignals(company(), [old, again], RUN, WEEK).map((s) => s.type)).toContain("repost");
  });

  it("one role advertised in London and New York counts once, and the message names the UK one", () => {
    const kg = (city: string) => posting({ title: `Applied ML Engineer, Knowledge Graph - ${city}`, titleNorm: "applied ml engineer knowledge graph", location: city });
    const c = company({ name: "Reflexivity" });
    const s = detectSignals(c, [kg("New York"), kg("London")], RUN, WEEK);
    expect(s.filter((x) => x.type === "open_role")).toHaveLength(1);
    expect(draftMessage(c, null, s)).toContain("Reflexivity posted an Applied ML Engineer, Knowledge Graph role in London on 9 December.");
  });
});

describe("contacts follow Alex's rules, names on file included (Rillet, Tennr, Tem)", () => {
  const cto = (c: string): CuratedContact => ({ company: c, name: "Stelios Modes", title: "Co-founder and CTO", source: "x" });

  it("a CTO on file is not the contact at 100 staff or more: the card says who to find, with the CTO as fallback", () => {
    const a = assessCompany(company({ name: "Rillet", headcount: 190 }), [posting()], ctx([cto("Rillet")]));
    expect(a.contact).toMatchObject({ name: null, title: "Head of Data or VP Engineering" });
    expect(a.checkFirst.join(" ")).toContain("not the CTO");
    expect(a.checkFirst.join(" ")).toContain("Stelios Modes (Co-founder and CTO) is on file as a fallback");
    expect(a.message).not.toMatch(/^Stelios/);
  });

  it("under 100 staff the CTO on file is the contact", () => {
    const a = assessCompany(company({ name: "Rillet", headcount: 80 }), [posting()], ctx([cto("Rillet")]));
    expect(a.contact?.name).toBe("Stelios Modes");
  });

  it("when the ad names the hiring manager, that person comes before a different name on file", () => {
    const hint = "Behavioural interview with our ML Leader, hiring manager for this role (30 mins).";
    const gm: CuratedContact = { company: "Tem", name: "Berian James", title: "General Manager, Rosso", source: "x" };
    const a = assessCompany(company({ name: "Tem", headcount: 320 }), [posting({ managerHint: hint })], ctx([gm]));
    expect(a.contact).toMatchObject({ name: null, title: "ML lead" });
    expect(a.checkFirst.join(" ")).toContain("The ad names the ML lead as the hiring manager");
  });

  it("reads the hiring manager from the ad, but not from scam warnings or 'reporting to investors'", () => {
    expect(managerHintFrom("We help companies automate finance, from closing the books to reporting to investors.")).toBeNull();
    expect(managerHintFrom("If you have been contacted by someone claiming to be a Garner recruiter or a hiring manager, report it.")).toBeNull();
    expect(titleFromHint(managerHintFrom("This role will report to the Manager of the Machine Learning Operations team."))).toBe("ML Operations manager");
    expect(titleFromHint("Reporting to a Machine Learning Team Lead, you will build control systems.")).toBe("ML lead");
    expect(titleFromHint("First call with our Talent Team (30 mins).")).toBeNull();
  });
});

describe("messages name the role's own place and claim only what the brief gives", () => {
  it("a UK remote role is said to be remote in the UK, with a short role name", () => {
    const c = company({ name: "Tem" });
    const s = detectSignals(c, [posting({ title: "Senior Staff Machine Learning Engineer - Pricing", titleNorm: "senior staff machine learning engineer pricing", level: "staff", location: "United Kingdom (Remote)" })], RUN, WEEK);
    expect(draftMessage(c, null, s)).toBe("Tem posted a remote Senior Staff ML Engineer, Pricing role in the UK on 9 December. I place senior ML and data engineers. Open to connecting? Alex");
  });

  it("one job at two levels reads as one sentence", () => {
    const c = company({ name: "Rillet", hqCity: "New York", country: "US" });
    const role = (level: "Staff" | "Senior") =>
      posting({ title: `${level} Applied AI Engineer, Agent Platform`, titleNorm: `${level.toLowerCase()} applied ai engineer agent platform`, level: level === "Staff" ? "staff" : "senior", location: "New York City (Remote)", postedAt: "2026-12-16", firstPostedAt: "2026-12-16" });
    const s = detectSignals(c, [role("Senior"), role("Staff")], RUN, WEEK);
    expect(draftMessage(c, null, s)).toContain("Rillet posted Staff and Senior Applied AI Engineer roles (Agent Platform) in New York on 16 December.");
    const step2 = draftFollowUp(c, null, s);
    expect(step2).toContain("on a contingent fee. Would 15 minutes this week be useful? Alex");
    expect(lintMessage(step2, null)).toEqual([]);
  });

  it("no message claims a sector or city track record, and the linter catches one that does", () => {
    const a = assessCompany(company({ name: "Tennr", industry: "healthtech", hqCity: "New York", headcount: 360 }), [posting({ location: "New York City Office" })], ctx());
    expect(a.message).not.toMatch(/teams in/);
    expect(lintMessage("Tyler, Tennr posted a role. I place senior ML engineers with healthtech teams in New York. Open to connecting? Alex")).toContain(
      "claims a track record or a pool the brief does not give",
    );
    expect(lintMessage("Tom, I will bring a short list of engineers. Alex")).not.toEqual([]);
    expect(shortRole("Senior Staff Machine Learning Engineer - Pricing")).toBe("Senior Staff ML Engineer, Pricing");
  });
});

describe("UK first (call notes)", () => {
  it("a UK role ranks above a fresher US one", () => {
    const uk = assessCompany(company({ id: "u", name: "Tem" }), [posting({ companyId: "u", location: "United Kingdom (Remote)", postedAt: "2026-12-09", firstPostedAt: "2026-12-09" })], ctx());
    const us = assessCompany(company({ id: "n", name: "Rillet", hqCity: "New York", country: "US", headcount: 80 }), [posting({ companyId: "n", location: "New York", postedAt: "2026-12-16", firstPostedAt: "2026-12-16" })], ctx());
    expect(topN([us, uk]).map((a) => a.company.name)).toEqual(["Tem", "Rillet"]);
  });
});
