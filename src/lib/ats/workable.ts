import { BoardNotFound, getJson, toIsoDate, type RawPosting } from "./common";

interface WorkableJob {
  title: string;
  shortcode: string;
  url?: string;
  published_on?: string;
  created_at?: string;
  city?: string;
  country?: string;
  telecommuting?: boolean;
  department?: string;
  function?: string;
  experience?: string;
}

/** https://apply.workable.com/api/v1/widget/accounts/{token}. No description, so the snippet is the structured fields. */
export async function fetchWorkable(token: string): Promise<RawPosting[]> {
  const { status, body } = await getJson<{ jobs: WorkableJob[] }>(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(token)}`);
  if (status === 404 || !body || !Array.isArray(body.jobs)) throw new BoardNotFound(`workable:${token}`);
  return body.jobs.map((j) => ({
    atsJobId: j.shortcode,
    title: j.title.trim(),
    location: [j.city, j.country].filter(Boolean).join(", ") + (j.telecommuting ? " (Remote)" : "") || null,
    url: j.url ?? `https://apply.workable.com/${token}/j/${j.shortcode}/`,
    postedAt: toIsoDate(j.published_on ?? j.created_at),
    department: j.department ?? null,
    snippet: [j.department, j.function, j.experience].filter(Boolean).join(". "),
    managerHint: null,
    // Workable's public widget has no description, so there is nothing to read.
    noAgency: null,
  }));
}
