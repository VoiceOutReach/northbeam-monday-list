-- Northbeam Talent and its protected clients (launch brief). Dates are the first of the month the
-- brief gives; Alex still has to confirm Copperline's exact last-fee date (open item from the call).
insert into public.agencies (id, name, term_start) values
  ('8d0ced8b-f7c2-470b-853f-860f03976680', 'Northbeam Talent', '2026-12-03'),
  -- A second agency with its own data, used only to prove isolation (see README, tests).
  ('087cede3-cb36-4ed7-8e31-f6bb1e24410f', 'Isolation Test Agency', '2026-12-03')
on conflict (id) do nothing;

insert into public.protected_clients (agency_id, name, last_fee_date) values
  ('8d0ced8b-f7c2-470b-853f-860f03976680', 'Orbit Freight', '2026-03-01'),
  ('8d0ced8b-f7c2-470b-853f-860f03976680', 'Copperline', '2026-06-01'),
  ('8d0ced8b-f7c2-470b-853f-860f03976680', 'Halden Bank', '2025-09-01')
on conflict (agency_id, name) do nothing;

-- Protected clients as companies too, so the page can show them held out. They have no public board.
insert into public.companies (agency_id, name, ats, ats_token, industry, stage, headcount, city, country, seed_note) values
  ('8d0ced8b-f7c2-470b-853f-860f03976680', 'Orbit Freight', 'none', 'orbit-freight', 'other', 'B', 90, 'Austin', 'US', 'Protected client (launch brief)'),
  ('8d0ced8b-f7c2-470b-853f-860f03976680', 'Copperline', 'none', 'copperline', 'other', 'unknown', null, null, null, 'Protected client (launch brief)'),
  ('8d0ced8b-f7c2-470b-853f-860f03976680', 'Halden Bank', 'none', 'halden-bank', 'fintech', 'unknown', null, 'London', 'UK', 'Former client, protection ended Sep 2026')
on conflict (agency_id, ats, ats_token) do nothing;

-- One company for the isolation test agency. Northbeam's pages and runs must never see it.
insert into public.companies (agency_id, name, ats, ats_token, industry, stage, headcount, city, country, seed_note) values
  ('087cede3-cb36-4ed7-8e31-f6bb1e24410f', 'Isolation Test Co', 'none', 'isolation-test-co', 'fintech', 'B', 100, 'London', 'UK', 'Belongs to the isolation test agency')
on conflict (agency_id, ats, ats_token) do nothing;
