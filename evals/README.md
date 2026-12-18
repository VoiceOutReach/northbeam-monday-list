# Evals

**Question:** can the classifier tell which job ads Alex could place (a senior, staff, principal or lead ML or data engineer, hands on)?

**Labels:** 60 real ads from the 18 December pull, in [labels.json](labels.json). 24 were ads the classifier had called placeable, 22 it had called not placeable, and 14 the free title filter had dropped, so all three paths are tested. Claude suggested each label with a one line reason from the title alone, without seeing the classifier's answer. Hassan reviewed every row and settled the grey areas (for example: "Senior AI Engineer" counts, "Senior Data Scientist" does not). No labelled ad is used as an example in the prompt.

| | Precision | Recall | F1 | Right | Wrong calls |
|---|---|---|---|---|---|
| Keyword baseline | 100% | 35% | 0.52 | 7 of 20 found | 0 false, 13 missed |
| Classifier (gpt-5.4-nano) | 70% | 95% | 0.81 | 19 of 20 found | 8 false, 1 missed |

**Cost:** $0.013 per 100 ads (17,170 input and 7,948 output tokens). The first full run of 3,919 ads cost $0.06 because the free title filter dropped 3,471 before the model saw them.

**Why this model:** the task is reading a job title, which the smallest model does well enough, and it keeps a weekly run at a few cents. Recall matters more than precision here: a missed role never reaches Alex, while a false one is caught on the review page.

## Reading the numbers

The keyword baseline is never wrong but misses two thirds of the roles. It needs the words "machine learning" or "data engineer" beside "senior", so it misses "Senior AI Engineer", "Staff Engineer, Data Platform" and "Staff Applied AI Engineer".

The classifier finds almost everything but is too generous. Three in ten of its yeses are wrong.

## Error patterns

1. **Level missing from the title (4 of 8 false positives).** "Machine Learning Engineer" with no level, and three "Member of Technical Staff" roles. The model assumes seniority that the title does not state.
2. **Scientist and analytics roles (2 of 8).** "Senior Data Scientist" and a credit risk analytics lead were read as ML engineering.
3. **AI in the title, not in the job (2 of 8).** A platform engineer for AI tooling and an "AI Native Engineer" are software roles.
4. **The one miss** went the other way: "Senior AI Software Engineer, AI Enablement" was read as agent tooling.

## What I would change next

Tighten the prompt on pattern 1 (no stated level means not senior) and pattern 2, then re-label a fresh 60 so the fix is not tuned to this set. I did not do that before submitting, because changing the prompt after seeing these labels and reporting the same labels would flatter the result.

Run it yourself: `npm run eval`, or `GET /api/evals` on the deployed app.
