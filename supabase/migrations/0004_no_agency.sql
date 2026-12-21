-- The sentence in a job ad that turns agencies away ("No agency candidates"), read from the whole ad.
-- A company whose open ad has one is held out of the list: Alex's brief says half of what he sends goes to
-- companies that "only hire through their own team".
alter table public.postings add column if not exists no_agency text;
