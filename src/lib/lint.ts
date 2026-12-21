import { RULES } from "./config";

const BANNED: Array<[RegExp, string]> = [
  [/^\s*(hi|hey|hello)?[ ,]*i hope (this finds you|you('|’)re) well/i, "opens with 'I hope...'"],
  [/i came across your profile/i, "uses 'I came across your profile'"],
  [/i wanted to reach out/i, "uses 'I wanted to reach out'"],
  [/hope you('|’)re well|hope this finds you/i, "uses 'I hope you're well'"],
  [/\b(campaign|sequence|mailing list|our list)\b/i, "mentions lists, campaigns or sequences"],
  [/\b(guarantee|promise|will definitely|100%|risk[- ]free)\b/i, "makes a promise"],
  [/\b(amazing|impressive|incredible|love what you|congrat)/i, "pays a compliment"],
  [/\b(synergy|leverage|game[- ]changer|cutting[- ]edge|world[- ]class|rockstar|ninja)\b/i, "uses a buzzword"],
  // Copy rule: do not invent clients, placements, numbers or news. The brief gives Alex no named clients,
  // no city or sector track record, so a claim like "I place ML engineers with fintech teams in New York" fails.
  [/\b(i|we)(['’]ve| have)? placed\b|\bclients? (like|such as|include)\b|\b(with|at) [\w ]{0,30}teams in\b|\bshort ?list\b/i, "claims a track record or a pool the brief does not give"],
];

/** Problems with a message against the Part A copy rules. Empty means it passes. */
export function lintMessage(msg: string, maxChars: number | null = RULES.linkedinNoteMaxChars): string[] {
  const issues: string[] = [];
  if (maxChars !== null && msg.length > maxChars) issues.push(`over ${maxChars} characters (${msg.length})`);
  if (!/\bAlex\s*$/.test(msg)) issues.push("does not sign off 'Alex'");
  for (const [re, why] of BANNED) if (re.test(msg)) issues.push(why);
  return issues;
}
