# Evals

**Question:** can the classifier tell which job ads Alex could place (a senior, staff, principal or lead ML or data engineer, hands on)?

**Labels:** 60 real ads from the 18 December pull, in [labels.json](labels.json). 24 were ads the classifier had called placeable, 22 it had called not placeable, and 14 the free title filter had dropped, so all three paths are tested. Claude suggested each label with a one line reason from the title alone, without seeing the classifier's answer. Hassan reviewed every row, read the ads for the 18 judgement calls and changed one label (for example: "Senior AI Engineer" counts, "Senior Data Scientist" does not). No labelled ad is used as an example in the prompt.

| | Precision | Recall | F1 | Right | Wrong calls |
|---|---|---|---|---|---|
| Keyword baseline | 100% | 39% | 0.56 | 7 of 18 found | 0 false, 11 missed |
| Model alone (gpt-5.4-nano) | 68% | 94% | 0.79 | 17 of 18 found | 8 false, 1 missed |
| **Model plus code checks (what the run uses)** | **89%** | **94%** | **0.92** | 17 of 18 found | 2 false, 1 missed |

Run on 21 December 2026, after the review pass. **Cost:** $0.014 per 100 ads (17,290 input and 8,703 output tokens). The first full run of 3,919 ads cost $0.06 because the free title filter dropped 3,471 before the model saw them.

**Why this model:** the task is reading a job title, which the smallest model does well enough, and it keeps a weekly run at a few cents. Recall matters more than precision here: a missed role never reaches Alex, while a false one is caught on the review page.

## What changed in the review pass (21 December)

The reviewer asked for every card to be read next to its job ad. That showed the model saying yes to roles Alex does not place: a research scientist, a lead data scientist, an actuarial model developer, and "Member of Technical Staff" roles with no level. So the model's yes now goes through code checks before it can reach the list ([src/lib/classify.ts](../src/lib/classify.ts), `placeableByCode`): the title must be an ML, ML platform or data engineering title, scientist, analyst, model developer, solutions, architect and forward deployed roles are out, and "Member of Technical Staff" does not count as a level. The checks also run on answers already stored, so last week's wrong yes cannot come back.

**Three labels changed, each because the brief or the ad says so.** The run now says no to all three, so changing them helps the score, and the numbers on the old labels are below for comparison.

| Ad | Was | Now | Why |
|---|---|---|---|
| Monzo, Lead Machine Learning Scientist | yes | no | A scientist role. Alex's roles list is engineers only. |
| Modal, Member of Technical Staff, ML Performance | yes | no | No level stated. Alex places Senior, Staff and Principal. |
| Encord, Senior Engineer, High Performance Data Systems | yes | no | The ad is a distributed systems role in Rust, C++ and Go, not data engineering. |

On the labels as they were before the review (21 yes), the run scores 89% precision and 81% recall.

## Reading the numbers

The keyword baseline is never wrong but misses three in five roles. It needs the words "machine learning" or "data engineer" beside "senior", so it misses "Senior AI Engineer", "Staff Engineer, Data Platform" and "Staff Applied AI Engineer".

The model alone finds nearly all of them, but about one in three of its yeses is wrong. The code checks remove six of its eight wrong yeses without losing a right one: the one miss below is the model's own no.

**The model is not perfectly repeatable.** Runs on the same prompt and labels have moved by up to five points between runs. Treat these figures as plus or minus five points. In the weekly run this does not cause flip flopping, because each ad is classified once and the answer is stored.

## Error patterns left

1. **Level missing from the title (1 false yes).** Faculty's "Machine Learning Engineer" states no level and the model assumed senior.
2. **AI in the title, not in the job (1 false yes).** Signal AI's "Senior AI Native Engineer" is a software role.
3. **One miss.** Extend's "Senior AI Software Engineer, AI Enablement" was read as tooling. It is a close call either way.

## What I would change next

Label a fresh 60 ads that played no part in writing the code checks, so the 89% is measured on ads the checks were not tuned to. Then, for titles with no stated level, read the years asked for from the whole ad rather than the 300 character snippet.

Run it yourself: `npm run eval`, or `GET /api/evals` on the deployed app.
