# The Monday List: Northbeam Talent

A weekly list of companies worth a call from a recruiter who places senior ML engineers. It reads public job boards, finds the hiring signals, picks who to contact, drafts a first message, and puts it all on one page for the owner to approve.

- **Review page:** https://northbeam-monday-list.vercel.app (no login)
- **Client message:** [docs/CLIENT_MESSAGE.md](docs/CLIENT_MESSAGE.md) · **Proposal:** [docs/PROPOSAL.md](docs/PROPOSAL.md) · **Evals:** [evals/](evals/)

## How to run it

```bash
npm install
cp .env.example .env.local   # fill in Supabase, OpenAI and a CRON_SECRET
# apply supabase/migrations/*.sql to a Supabase project, in order
npm run dev                  # review page on http://localhost:3000
curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/run   # one weekly run
npm test                     # 39 tests on the rules
npm run eval                 # precision, recall and cost on the hand labels
```

On Vercel a cron calls `/api/run` every Monday at 06:00 UTC.

## What a run does

1. **Pull** the seed companies' public job boards (Greenhouse, Ashby, Lever, Workable APIs). No login, no LinkedIn, no paid data.
2. **Classify** each new ad once: function, level, and whether Alex could place it. A free title filter drops obvious non-matches. The rest go to `gpt-5.4-nano` in batches of 8. Results are cached by a hash of the ad, so no ad is paid for twice.
3. **Find signals** in code, not in the model: an open role posted in the last 30 days, a repost 21 or more days after the first post, or 4 or more roles in one function in 30 days.
4. **Apply Alex's rules:** UK first, New York and Boston from week 3, 30 to 500 staff, Series A to C, three industries, Data Engineer only beside an ML role, no "Head of" roles, protected clients held out for 12 months after the last fee.
5. **Rank, pick a contact, draft two messages.** The score is one sentence on each card. Contacts are hiring managers only. Alex's call notes say what works is a LinkedIn connection request, then a message two days after it is accepted, so each card has both: step 1 asks to connect, step 2 asks for the call. Both come from a template and a linter enforces the copy rules.

First live run: 3,919 ads, 81 seconds, $0.06. Second run: 9 seconds, $0, no duplicates.

## How the seed list was built

180 companies in [src/data/seed-companies.json](src/data/seed-companies.json), 157 of them plausible Northbeam clients.

1. I listed companies that match Alex's intake form: fintech, healthtech or B2B software, Series A to C, 30 to 500 staff, based in London, Manchester, New York or Boston. Sources were public funding news, VC portfolio job pages and companies already seen while researching Part A.
2. For each, I looked for a public job board on Greenhouse, Ashby, Lever or Workable and checked the board was really that company. Sixteen name matches were the wrong company and were dropped.
3. Industry, stage, size and city were typed by hand from public pages. Sizes are approximate.
4. 23 companies are kept on purpose although they break a rule (too big, too late a stage, wrong industry, acquired). They prove the rules hold them out. Six plausible companies have no supported job board, so they are listed but no roles are pulled.

## Measured, not claimed

On 60 hand labelled ads ([evals/](evals/README.md)):

| | Precision | Recall |
|---|---|---|
| Keyword baseline | 100% | 33% |
| Classifier (gpt-5.4-nano) | 73% | 90% |

Cost: $0.013 per 100 ads. The classifier finds nearly every placeable role but is too generous on titles with no stated level ("Member of Technical Staff") and on data scientist roles. Those land on the review page, where Alex sends them back.

## Decisions and reasons

- **Rules in code, judgement in the model.** The model only reads a title, location and 300 characters. Dates, places, size and protected clients are plain code with tests, so a wrong answer can be traced to one line.
- **Template messages, not generated ones.** Every message opens on one checked fact from the job board. A model would write nicer prose and sometimes invent the fact.
- **Safe weekly runs.** Ads are merged by board id, closed only after a successful fetch, and a run can never change a reviewer's decision (a database trigger rejects it). Decisions are append only. If a draft changes after approval, the card says so and keeps the approved text.
- **OpenAI's smallest model.** Classifying a title is an easy task, and it cost $0.06 for the whole first run. See the evals for accuracy.
- **Check first notes** wherever a human should look: no public name, unknown size, or a contact who is the closest match and not the exact title.

## How 30 agencies' data is kept apart

Every row carries an `agency_id`, and Postgres row level security only returns rows whose `agency_id` matches the agency on the request. The app connects with the public key, so even a bug in the app cannot read another agency's rows. This was tested: a second agency in the same database sees none of Northbeam's companies, and a cross agency insert is rejected. Protected clients, decisions and model spend are all scoped the same way. In production each agency would sign in, and the `agency_id` would come from their session and not from a server setting.

## What was cut

- **A full top 20.** The brief asks for 20. This week 30 companies show a signal (18 open role, 12 other signal), but 11 of those break Alex's rules on size, stage or industry. That leaves 19 cards (11 open role, 8 other signal), and the list is not padded.
- **Nine contact names.** Ten cards name a person with a source. Nine give a job title, a check first note and a "Find this person" button that opens a ready made web search. The app does not look names up by itself; a weekly search step with human confirmation is the next thing to build.
- **Login and per agency sign in.** The brief says no login. The data model is ready for it.
- **Generated copy, email sending, reply tracking.** Out of scope, and no outreach was allowed.
- **Funding and headcount lookups.** Size and stage are typed by hand in the seed file. Research for contacts found three of them wrong (two companies over 500 staff, one acquired), which are now fixed.

## Known weak spots

- The last eight cards are "other signal" companies that posted several general engineering roles. That is a weak reason to write to them.
- The classifier is right on about 3 of 4 yeses, and its answers vary a little between runs. Data scientist roles and titles with no stated level are the main misses.
- Repost history only goes back as far as each board publishes.

## What breaks first at 30 agencies

1. **The run time.** One agency takes 81 seconds on a first run. Thirty in one request would pass Vercel's 300 second limit, so each agency needs its own queued run.
2. **Job board rate limits.** Agencies overlap on companies. Postings should be pulled once per board and shared, with only the rules and lists per agency. Today they are stored per agency.
3. **Seed upkeep.** Thirty hand typed company lists will go stale fast. Size and stage need a source.
4. **The open review page.** Fine for one pilot, not for thirty clients.

## Model spend

Under $1 in total for Part B. Receipt on request.
