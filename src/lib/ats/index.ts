import type { Ats, RawPosting } from "./common";
import { fetchAshby } from "./ashby";
import { fetchGreenhouse } from "./greenhouse";
import { fetchLever } from "./lever";
import { fetchWorkable } from "./workable";

export * from "./common";

const FETCHERS: Record<Ats, (token: string) => Promise<RawPosting[]>> = {
  greenhouse: fetchGreenhouse,
  lever: fetchLever,
  ashby: fetchAshby,
  workable: fetchWorkable,
};

export function isAts(v: string): v is Ats {
  return v in FETCHERS;
}

/** Fetch every open posting on one company's public board. Throws BoardNotFound for a dead token. */
export async function fetchBoard(ats: Ats, token: string): Promise<RawPosting[]> {
  return FETCHERS[ats](token);
}

/** Run async work over items with a fixed number of workers (polite to the boards, fast enough for 150+ companies). */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}
