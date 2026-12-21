import { BoardNotFound, getJson, htmlToText, managerHintFrom, noAgencyFrom, snippetFrom, toIsoDate, type RawPosting } from "./common";

interface GhJob {
  id: number;
  title: string;
  location?: { name?: string };
  absolute_url?: string;
  first_published?: string;
  updated_at?: string;
  content?: string;
  departments?: Array<{ name: string }>;
}

/**
 * https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true (first_published is on each job),
 * falling back to Greenhouse's EU instance, which some UK companies use.
 */
export async function fetchGreenhouse(token: string): Promise<RawPosting[]> {
  let body: { jobs: GhJob[] } | null = null;
  for (const host of ["boards-api.greenhouse.io", "boards-api.eu.greenhouse.io"]) {
    const r = await getJson<{ jobs: GhJob[] }>(`https://${host}/v1/boards/${encodeURIComponent(token)}/jobs?content=true`);
    if (r.status !== 404 && r.body) {
      body = r.body;
      break;
    }
  }
  if (!body) throw new BoardNotFound(`greenhouse:${token}`);
  return body.jobs.map((j) => {
    const text = htmlToText(j.content);
    return {
      atsJobId: String(j.id),
      title: j.title.trim(),
      location: j.location?.name ?? null,
      url: j.absolute_url ?? null,
      postedAt: toIsoDate(j.first_published ?? j.updated_at),
      department: j.departments?.[0]?.name ?? null,
      snippet: snippetFrom(text),
      managerHint: managerHintFrom(text),
      noAgency: noAgencyFrom(text),
    };
  });
}
