# The Monday List: Northbeam Talent

A weekly list of companies worth a call from a recruiter who places senior ML engineers. It reads public job boards, finds the hiring signals, picks who to contact, drafts a first message, and puts it all on one page for the owner to approve.

- **Review page:** https://northbeam-monday-list.vercel.app (no login)
- **Walkthrough video:** https://www.loom.com/share/72c2a81ee286488e94cc207877b429dc
- **Client message:** [docs/CLIENT_MESSAGE.md](docs/CLIENT_MESSAGE.md) · **Proposal:** [docs/PROPOSAL.md](docs/PROPOSAL.md) · **Evals:** [evals/](evals/)

## Review pass, 21 December

I read every card next to its job ad. 15 of the 18 cards should not have gone out. Each mistake is now a rule in code, with a test named after the card it caught ([tests/review-pass.test.ts](tests/review-pass.test.ts)).

| What the ads showed | Cards | Fix in the system |
|---|---|---|
| The ad turns agencies away ("No agency candidates") | Reflexivity, Relation Therapeutics | The pull reads the whole ad, not a 300 character snippet, and holds the company out |
| Not a role Alex places: research scientist, data scientist, actuarial model developer, systems engineer, "Member of Technical Staff" with no level | PhysicsX, Nourish, hyperexponential, Encord, Liquid AI | The model's yes is checked in code against the brief's roles list, including answers already stored |
| "Other signal" made of general engineering, solutions and security roles, some in Belgrade and Hyderabad | Modal, Cohere Health, incident.io, Lawhive, Rho, Lightning AI, Kaluza | Other signal counts only ML and data engineering roles in Alex's places, one per title |
| A new New York opening read as a repost of a London role that never came down, then placed in London by the message | PhysicsX | A repost is the same role in the same place, taken down first. Messages name the role's own place |
| One role in two cities counted as two | Reflexivity | One role per title |
| A CTO picked at 190 and 360 staff, and a contact the ad does not name as hiring manager | Rillet, Tennr, Tem | Names on file follow the same rule (CTO only under 100 staff), and the hiring manager the ad names comes first |
| A pitch line claiming teams Alex has not placed with ("with fintech teams in New York") | every card | Messages state only what the brief gives, and the linter fails a claimed track record |
| Seed facts out of date: Garner Health raised a Series D, Rillet is Series C with about 190 staff | Garner Health, Rillet | Corrected, with the date checked |

This week's list is 3 cards: Tem, Rillet and Tennr. Each says who to find, because none of the hiring managers is named in public.

## What the brief asked for

| Part | Asked for | Where |
|---|---|---|
| B1 | Seed list of 150+ plausible clients, method documented | 156 plausible of 180, see "How the seed list was built" |
| B1 | Classify roles, protected clients, repost or volume signal, three lists | Live on the review page, both signals built |
| B2 | No duplicates, no paying twice, closed not deleted, decisions never changed, changed drafts flagged | "Safe weekly run" panel on the page, 61 tests |
| B3 | 50+ hand labels, precision and recall vs a keyword baseline, cost per 100, error patterns | 60 labels, [evals/](evals/README.md) |
| B4 | Ranked companies with signal, date, source, contact and why, first message, check first notes | 3 cards after the review pass, see "Scope choices" for why not 20 |
| B5 | One page, approve, send back, write your own, who and when stored, no login, isolation in 5 sentences | Review page, see "How 30 agencies' data is kept apart" |
| B6 | Message to the owner, README, video | [docs/CLIENT_MESSAGE.md](docs/CLIENT_MESSAGE.md), this file, link in the email |
| B7 | One page proposal | [docs/PROPOSAL.md](docs/PROPOSAL.md) |

## How to run it

```bash
npm install
cp .env.example .env.local   # fill in Supabase, OpenAI and a CRON_SECRET
# apply supabase/migrations/*.sql to a Supabase project, in order
npm run dev                  # review page on http://localhost:3000
curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/run   # one weekly run
npm test                     # 61 tests on the rules
npm run eval                 # precision, recall and cost on the hand labels
```

On Vercel a cron calls `/api/run` every Monday at 06:00 UTC.

## What a run does

1. **Pull** the seed companies' public job boards (Greenhouse, Ashby, Lever, Workable APIs), and read each whole ad for a line that turns agencies away. No login, no LinkedIn, no paid data.
2. **Classify** each new ad once: function, level, and whether Alex could place it. A free title filter drops obvious non-matches. The rest go to `gpt-5.4-nano` in batches of 8. Results are cached by a hash of the ad, so no ad is paid for twice. The model's yes is then checked in code against Alex's roles list: no scientist, analyst, solutions or architect roles, and "Member of Technical Staff" is not a level.
3. **Find signals** in code, not in the model: an open role posted in the last 30 days (one per title), a repost (the same role in the same place, taken down and put back up 21 or more days later), or a team being built (4 or more ML or data engineering roles in Alex's places in 30 days).
4. **Apply Alex's rules:** UK first, New York and Boston from week 3, 30 to 500 staff, Series A to C, three industries, Data Engineer only beside an ML role, no "Head of" roles, no company whose ad turns agencies away, protected clients held out for 12 months after the last fee.
5. **Rank, pick a contact, draft two messages.** The score is one sentence on each card. Contacts are hiring managers only: the one the ad names comes first, then the Head of Data or VP Engineering, and the CTO only under 100 staff. Names on file follow the same rule. Alex's call notes say what works is a LinkedIn connection request, then a message two days after it is accepted, so each card has both: step 1 asks to connect, step 2 asks for the call. Both come from a template that states only facts from the job board and the brief, and a linter enforces the copy rules.

First live run: 3,919 ads, 81 seconds, $0.06. Second run: 9 seconds, $0, no duplicates.

## How the seed list was built

180 companies in [src/data/seed-companies.json](src/data/seed-companies.json), 156 of them plausible Northbeam clients. In the 21 December run, 10 of those 156 were ruled out because their own job ads say no agencies.

1. I listed companies that match Alex's intake form: fintech, healthtech or B2B software, Series A to C, 30 to 500 staff, based in London, Manchester, New York or Boston. Sources were public funding news, VC portfolio job pages and companies already seen while researching Part A.
2. For each, I looked for a public job board on Greenhouse, Ashby, Lever or Workable and checked the board was really that company. Sixteen name matches were the wrong company and were dropped.
3. Industry, stage, size and city were typed by hand from public pages. Sizes are approximate.
4. 24 companies break a rule (too big, too late a stage, wrong industry, wrong city, acquired). 23 are kept on purpose to prove the rules hold them out. Garner Health joined them on 21 December, when a second check found a Series D. Six plausible companies have no supported job board, so they are listed but no roles are pulled.

## Measured, not claimed

On 60 hand labelled ads ([evals/](evals/README.md)):

| | Precision | Recall |
|---|---|---|
| Keyword baseline | 100% | 39% |
| Model alone (gpt-5.4-nano) | 68% | 94% |
| Model plus code checks (what the run uses) | 89% | 94% |

Cost: $0.014 per 100 ads. The code checks added in the review pass remove six of the model's eight wrong yeses without losing a right one. Three labels changed in the review, each because the brief or the ad says so; on the old labels the run scores 89% precision and 81% recall. Details and the remaining errors are in [evals/](evals/README.md).

## Decisions and reasons

- **Rules in code, judgement in the model.** The model only reads a title, location and 300 characters. Dates, places, size, protected clients, agency refusals and the roles list are plain code with tests, and the model's yes is checked again in code, so a wrong answer can be traced to one line.
- **Template messages, not generated ones.** Every message opens on one checked fact from the job board. A model would write nicer prose and sometimes invent the fact.
- **Safe weekly runs.** Ads are merged by board id, closed only after a successful fetch, and a run can never change a reviewer's decision (a database trigger rejects it). Decisions are append only. If a draft changes after approval, the card says so and keeps the approved text.
- **OpenAI's smallest model.** Classifying a title is an easy task, and it cost $0.06 for the whole first run. See the evals for accuracy.
- **Check first notes** wherever a human should look: no public name, unknown size, or a contact who is the closest match and not the exact title.

## How 30 agencies' data is kept apart

Every row carries an `agency_id`, and Postgres row level security only returns rows whose `agency_id` matches the agency on the request. The app connects with the public key, so even a bug in the app cannot read another agency's rows. This was tested: a second agency in the same database sees none of Northbeam's companies, and a cross agency insert is rejected. Protected clients, decisions and model spend are all scoped the same way. In production each agency would sign in, and the `agency_id` would come from their session and not from a server setting.

## Scope choices: what was cut and why

Everything in the brief is delivered. These are the places where I chose a smaller or stricter version, and the reason.

- **3 companies, not 20.** After the review pass, 10 companies show an open role this week and 7 of them break Alex's rules: one turns agencies away, the rest are too big, too late a stage or a consultancy. I kept the rules. On this week's rate, 20 good cards a week needs a seed list several times larger, not looser rules.
- **A job title where no name is public.** All three cards give the job title to find (the ML lead the ad names, or the Head of Data or VP Engineering), with the name on file as a fallback and a "Find this person" button that opens a ready made search. Names are looked up by a person, not scraped.
- **Template messages, not generated ones.** A template can only state a fact that came from the job board. That matters more here than nicer prose.
- **No login.** The brief asks for none. Runs are still protected by a key, and the data model is ready for per agency sign in.
- **Size and stage typed by hand.** No paid enrichment was allowed. Six records have turned out wrong (three during contact research, three in the review pass) and were corrected.
- **No sending and no reply tracking.** No outreach was allowed, so the page stops at copy and paste.

## What I would watch

- Every card this week needs a name found before it can be sent. The "Find this person" search makes it quick, but it is a manual step.
- After the code checks, the classifier is right on about 9 of 10 yeses, and its answers vary a little between runs. The review page is the safety net.
- Size and stage come from the seed list and go stale: three were wrong this week. They need a refresh each quarter.
- Repost history only goes back as far as each board publishes.

## What breaks first at 30 agencies

1. **The run time.** One agency takes 81 seconds on a first run. Thirty in one request would pass Vercel's 300 second limit, so each agency needs its own queued run.
2. **Job board rate limits.** Agencies overlap on companies. Postings should be pulled once per board and shared, with only the rules and lists per agency. Today they are stored per agency.
3. **Seed upkeep.** Thirty hand typed company lists will go stale fast. Size and stage need a source.
4. **The open review page.** Fine for one pilot, not for thirty clients.

## Model spend

Under $1 in total for Part B. Receipt on request.
