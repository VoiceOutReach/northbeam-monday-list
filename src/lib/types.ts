import type { Industry, ListName, Stage } from "./config";
import type { Fn, Level } from "./classify";

export interface Company {
  id: string;
  name: string;
  ats: string;
  atsToken: string;
  industry: Industry;
  stage: Stage;
  headcount: number | null;
  hqCity: string | null;
  country: string | null;
}

export interface Posting {
  id: string;
  companyId: string;
  atsJobId: string;
  title: string;
  titleNorm: string;
  location: string | null;
  url: string | null;
  snippet: string;
  managerHint: string | null;
  /** The ad's own words turning agencies away, if it has any. A company with one is held out. */
  noAgency: string | null;
  /** Latest publish date the board reports. */
  postedAt: string | null;
  /** Earliest publish date we have ever seen for this posting (kept when a board republishes). */
  firstPostedAt: string | null;
  firstSeen: string;
  lastSeen: string;
  closedAt: string | null;
  /** Set when a posting we had marked closed shows up open again. */
  reopenedAt: string | null;
  status: "open" | "closed";
  function: Fn | null;
  level: Level | null;
  placeable: boolean | null;
  classifyReason: string | null;
}

export type SignalType = "open_role" | "repost" | "volume";

export interface Signal {
  type: SignalType;
  detail: string;
  signalDate: string;
  sourceUrl: string | null;
  posting?: Posting;
  fn?: Fn;
  count?: number;
  /** Volume: date of the earliest role in the window. Repost: the date the role first went up. */
  since?: string;
  /** Volume: what kind of roles were counted, for copy ("ML engineering", "ML and data engineering"). */
  label?: string;
}

export interface ProtectedClient {
  name: string;
  lastFeeDate: string;
}

export interface CuratedContact {
  company: string;
  name: string;
  title: string;
  source: string;
  note?: string;
}

export interface Contact {
  name: string | null;
  title: string;
  reason: string;
  source: string | null;
}

export interface Assessment {
  company: Company;
  list: ListName;
  icpFit: boolean;
  icpNotes: string[];
  protectedUntil: string | null;
  signals: Signal[];
  lead: Signal | null;
  score: number;
  scoreReason: string;
  checkFirst: string[];
  contact: Contact | null;
  message: string | null;
  /** Step 2, sent two days after the connection is accepted. */
  followUp: string | null;
}
