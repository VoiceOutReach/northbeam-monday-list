import { RULES } from "./config";

const DAY = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD in UTC. */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s.length === 10 ? `${s}T00:00:00Z` : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Whole days from a to b (b - a), using UTC dates. */
export function daysBetween(a: Date, b: Date): number {
  const ua = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const ub = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  return Math.round((ub - ua) / DAY);
}

export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime());
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

/** Pilot week number. Week 1 starts on the term start date (Thu 3 Dec 2026). */
export function pilotWeek(runDate: Date, termStart: string = RULES.termStart): number {
  const start = parseDate(termStart)!;
  const days = daysBetween(start, runDate);
  return days < 0 ? 0 : Math.floor(days / 7) + 1;
}

/** The Monday a list is for: today if it is Monday, otherwise the next Monday. */
export function listMonday(runDate: Date): string {
  const d = new Date(Date.UTC(runDate.getUTCFullYear(), runDate.getUTCMonth(), runDate.getUTCDate()));
  const dow = d.getUTCDay(); // 0 Sun .. 6 Sat
  const add = dow === 1 ? 0 : (8 - dow) % 7;
  return isoDate(new Date(d.getTime() + add * DAY));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * "7 December" (British). With a reference date, a date from an earlier year more than 60 days back
 * gets its year ("19 December 2025"), so it can't be read as a date still to come.
 */
export function dayMonth(d: Date, ref?: Date): string {
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return ref && d.getUTCFullYear() !== ref.getUTCFullYear() && daysBetween(d, ref) > 60 ? `${base} ${d.getUTCFullYear()}` : base;
}

/** "July" or "July 2025" when the year differs from the reference year. */
export function monthName(d: Date, ref?: Date): string {
  const m = MONTHS[d.getUTCMonth()];
  return ref && ref.getUTCFullYear() !== d.getUTCFullYear() ? `${m} ${d.getUTCFullYear()}` : m;
}

/** "7 Dec 2026" for the review page. */
export function shortDate(s: string | null | undefined): string {
  const d = parseDate(s);
  if (!d) return "";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
}
