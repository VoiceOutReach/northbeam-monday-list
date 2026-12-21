import { BoardNotFound, getJson, managerHintFrom, noAgencyFrom, snippetFrom, toIsoDate, type RawPosting } from "./common";

interface LeverJob {
  id: string;
  text: string;
  hostedUrl?: string;
  createdAt?: number;
  categories?: { location?: string; team?: string; allLocations?: string[] };
  descriptionPlain?: string;
  lists?: Array<{ text: string; content: string }>;
}

/** https://api.lever.co/v0/postings/{token}?mode=json, falling back to Lever's EU instance. */
export async function fetchLever(token: string): Promise<RawPosting[]> {
  let jobs: LeverJob[] | null = null;
  for (const host of ["api.lever.co", "api.eu.lever.co"]) {
    const { status, body } = await getJson<LeverJob[]>(`https://${host}/v0/postings/${encodeURIComponent(token)}?mode=json`);
    if (status !== 404 && body) {
      jobs = body;
      break;
    }
  }
  if (!jobs) throw new BoardNotFound(`lever:${token}`);
  return jobs.map((j) => {
    const plain = [j.descriptionPlain ?? "", ...(j.lists ?? []).map((l) => `${l.text}. ${l.content.replace(/<[^>]+>/g, "\n")}`)].join("\n");
    const text = plain.replace(/\s+/g, " ");
    const locs = j.categories?.allLocations?.length ? j.categories.allLocations.join(" / ") : j.categories?.location;
    return {
      atsJobId: j.id,
      title: j.text.trim(),
      location: locs ?? null,
      url: j.hostedUrl ?? null,
      postedAt: toIsoDate(j.createdAt ?? null),
      department: j.categories?.team ?? null,
      snippet: snippetFrom(text),
      managerHint: managerHintFrom(text),
      noAgency: noAgencyFrom(plain),
    };
  });
}
