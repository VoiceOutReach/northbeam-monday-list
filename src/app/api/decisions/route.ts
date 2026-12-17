import { z } from "zod";
import { lintMessage } from "@/lib/lint";
import { db, defaultAgencyId, must } from "@/lib/db";

export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), reviewItemId: z.uuid(), decidedBy: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal("send_back"), reviewItemId: z.uuid(), decidedBy: z.string().trim().min(1).max(80), comment: z.string().trim().min(1).max(2000) }),
  z.object({ action: z.literal("rewrite"), reviewItemId: z.uuid(), decidedBy: z.string().trim().min(1).max(80), newMessage: z.string().trim().min(1).max(2000) }),
]);

/**
 * Approve, send back with a comment, or save your own version. Every decision is stored with who and when,
 * and never overwritten: the history is append-only (the database refuses updates and deletes).
 */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid decision", issues: parsed.error.issues.map((i) => i.message) }, { status: 400 });
  const b = parsed.data;
  try {
    const client = db("owner");
    const item = must(await client.from("review_items").select("id,draft_message,final_message,status").eq("id", b.reviewItemId).maybeSingle(), "load item") as {
      id: string;
      draft_message: string;
      final_message: string | null;
      status: string;
    } | null;
    if (!item) return Response.json({ error: "Not found" }, { status: 404 });
    const current = item.final_message ?? item.draft_message;

    must(
      await client.from("decisions").insert({
        agency_id: defaultAgencyId(),
        review_item_id: item.id,
        action: b.action,
        comment: b.action === "send_back" ? b.comment : null,
        new_message: b.action === "rewrite" ? b.newMessage : null,
        message_at_decision: current,
        decided_by: b.decidedBy,
      }),
      "save decision",
    );

    const update =
      b.action === "approve"
        ? { status: "approved", final_message: current, approved_message: current, changed_since_approval: false }
        : b.action === "rewrite"
          ? { status: "rewritten", final_message: b.newMessage, approved_message: null, changed_since_approval: false }
          : { status: "sent_back" };
    must(await client.from("review_items").update(update).eq("id", item.id), "update item");

    const warnings = b.action === "rewrite" ? lintMessage(b.newMessage) : [];
    return Response.json({ ok: true, warnings });
  } catch (e) {
    return Response.json({ error: String((e as Error).message ?? e) }, { status: 500 });
  }
}
