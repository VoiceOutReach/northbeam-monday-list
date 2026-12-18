-- Step 2 of Alex's sequence: the message sent two days after a connection request is accepted.
-- Drafted by each run beside the connection note. A run may rewrite it; it never touches a decision.
alter table public.review_items add column if not exists draft_followup text;
