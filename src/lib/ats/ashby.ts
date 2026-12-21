import { BoardNotFound, getJson, managerHintFrom, noAgencyFrom, snippetFrom, toIsoDate, type RawPosting } from "./common";

interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  secondaryLocations?: Array<{ location: string }>;
  department?: string;
  team?: string;
  isListed?: boolean;
  isRemote?: boolean;
  publishedAt?: string;
  jobUrl?: string;
  descriptionPlain?: string;
}

/** https://api.ashbyhq.com/posting-api/job-board/{token} (publishedAt is the publish date). */
export async function fetchAshby(token: string): Promise<RawPosting[]> {
  const { status, body } = await getJson<{ jobs: AshbyJob[] }>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}`);
  if (status === 404 || !body || !Array.isArray(body.jobs)) throw new BoardNotFound(`ashby:${token}`);
  return body.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const plain = j.descriptionPlain ?? "";
      const text = plain.replace(/\s+/g, " ");
      const locs = [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter(Boolean);
      const loc = locs.join(" / ") + (j.isRemote && !/remote/i.test(locs.join(" ")) ? " (Remote)" : "");
      return {
        atsJobId: j.id,
        title: j.title.trim(),
        location: loc || null,
        url: j.jobUrl ?? null,
        postedAt: toIsoDate(j.publishedAt),
        department: j.department ?? j.team ?? null,
        snippet: snippetFrom(text),
        managerHint: managerHintFrom(text),
        // Read with its line breaks: the refusal is often a bare line.
        noAgency: noAgencyFrom(plain),
      };
    });
}
