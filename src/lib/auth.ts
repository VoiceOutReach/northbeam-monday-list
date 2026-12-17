import { timingSafeEqual } from "node:crypto";

/**
 * Admin routes (run, health, evals) need CRON_SECRET, sent as "Authorization: Bearer <secret>".
 * Vercel Cron sends exactly that header when CRON_SECRET is set on the project.
 */
export function isAdmin(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : (new URL(req.url).searchParams.get("key") ?? "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}
