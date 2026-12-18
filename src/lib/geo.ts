import { RULES } from "./config";

export type Place = "london" | "manchester" | "uk_other" | "uk_remote" | "new_york" | "boston" | "us_other" | "remote" | "other";

const PATTERNS: Array<[Place, RegExp]> = [
  ["london", /\blondon\b/i],
  ["manchester", /\bmanchester\b/i],
  ["new_york", /\bnew york\b|\bnyc\b|\bny\b,?\s*(usa|us|united states)?|\bbrooklyn\b|\bmanhattan\b/i],
  ["boston", /\bboston\b|\bcambridge,?\s*ma\b|\bsomerville\b/i],
];

const UK = /\b(uk|u\.k\.|united kingdom|england|scotland|wales|great britain|gb)\b/i;
const US = /\b(usa|u\.s\.|united states|us)\b/i;
const REMOTE = /\bremote\b|\banywhere\b|\bdistributed\b/i;
/** Words that describe how a role is worked without naming a place. */
const NOT_A_PLACE = /\b(fully|remote(ly)?|hybrid|on-?site|in-?office|office|anywhere|distributed|global(ly)?|worldwide|work from home|wfh|first|friendly|flexible|preferred|optional|or|and|based)\b/gi;

/** True when a location names somewhere besides "remote", as in "Tokyo, Japan (Remote)" or "Texas (Remote)". */
function namesAPlace(loc: string): boolean {
  return loc.toLowerCase().replace(NOT_A_PLACE, " ").replace(/[^\p{L}]+/gu, " ").trim().length > 0;
}

/** Every place a posting's location string mentions. */
export function places(location: string | null | undefined): Place[] {
  const loc = (location ?? "").trim();
  if (!loc) return [];
  const found = new Set<Place>();
  for (const [p, re] of PATTERNS) if (re.test(loc)) found.add(p);
  const remote = REMOTE.test(loc);
  // "Remote, Europe" or "EMEA" is not a UK role.
  if (/\b(europe|emea|eu|european union|germany|france|spain|netherlands|ireland|portugal|poland)\b/i.test(loc)) found.add("other");
  if (UK.test(loc)) {
    if (remote) found.add("uk_remote");
    else if (!found.has("london") && !found.has("manchester")) found.add("uk_other");
  }
  if (US.test(loc) && !found.has("new_york") && !found.has("boston")) found.add("us_other");
  // Only a role that names no place at all is "remote". Boards add "(Remote)" to any city:
  // "San Francisco (Remote)" is a San Francisco role, so it must not follow the company into scope.
  if (remote && found.size === 0) found.add(namesAPlace(loc) ? "other" : "remote");
  if (found.size === 0) found.add("other");
  return [...found];
}

/** Places Northbeam works this week. */
export function allowedPlaces(week: number): Set<Place> {
  const s = new Set<Place>(["london", "manchester", "uk_remote"]);
  if (week >= RULES.usFromWeek) {
    s.add("new_york");
    s.add("boston");
  }
  return s;
}

/**
 * Is a role in scope this week? A role counts if its location names an allowed place.
 * A fully remote role counts only when the company itself is based in an allowed city.
 */
export function roleInScope(location: string | null | undefined, companyCity: string | null | undefined, week: number): boolean {
  const allowed = allowedPlaces(week);
  const ps = places(location);
  if (ps.some((p) => allowed.has(p))) return true;
  if (ps.length === 0 || ps.every((p) => p === "remote")) {
    return places(companyCity).some((p) => allowed.has(p) && p !== "uk_remote");
  }
  return false;
}

/** "London", "Manchester", "New York", "Boston" or "the UK", for message copy. */
export function placeLabel(location: string | null | undefined, companyCity: string | null | undefined): string {
  const ps = [...places(location), ...places(companyCity)];
  if (ps.includes("london")) return "London";
  if (ps.includes("manchester")) return "Manchester";
  if (ps.includes("new_york")) return "New York";
  if (ps.includes("boston")) return "Boston";
  return "the UK";
}
