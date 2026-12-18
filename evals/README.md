# Evals

**Question:** can the classifier tell which job ads Alex could place (a senior, staff, principal or lead ML or data engineer, hands on)?

**Labels:** 60 real ads from the 18 December pull, in [labels.json](labels.json). 24 were ads the classifier had called placeable, 22 it had called not placeable, and 14 the free title filter had dropped, so all three paths are tested. Claude suggested each label with a one line reason from the title alone, without seeing the classifier's answer. Hassan reviewed every row, read the ads for the 18 judgement calls and changed one label (for example: "Senior AI Engineer" counts, "Senior Data Scientist" does not). No labelled ad is used as an example in the prompt.

| | Precision | Recall | F1 | Right | Wrong calls |
|---|---|---|---|---|---|
| Keyword baseline | 100% | 33% | 0.50 | 7 of 21 found | 0 false, 14 missed |
| Classifier (gpt-5.4-nano) | 73% | 90% | 0.81 | 19 of 21 found | 7 false, 2 missed |

**Cost:** $0.013 per 100 ads (17,170 input and 7,470 output tokens). The first full run of 3,919 ads cost $0.06 because the free title filter dropped 3,471 before the model saw them.

**Why this model:** the task is reading a job title, which the smallest model does well enough, and it keeps a weekly run at a few cents. Recall matters more than precision here: a missed role never reaches Alex, while a false one is caught on the review page.

## Reading the numbers

The keyword baseline is never wrong but misses two thirds of the roles. It needs the words "machine learning" or "data engineer" beside "senior", so it misses "Senior AI Engineer", "Staff Engineer, Data Platform" and "Staff Applied AI Engineer".

The classifier finds nine in ten but is too generous. About one in four of its yeses is wrong.

**The model is not perfectly repeatable.** An earlier run the same day, same prompt, scored 70% precision and 95% recall, and its wrong answers were not all the same ads. Treat these figures as plus or minus five points. In the weekly run this does not cause flip flopping, because each ad is classified once and the answer is stored.

## Error patterns

1. **Level missing from the title (4 of 7 false positives).** "Machine Learning Engineer" and "Machine Learning Research Engineer" with no level, and two "Member of Technical Staff" roles. The model assumes seniority the title does not state.
2. **Analyst and data science lead roles (2 of 7).** A senior business data analyst and a data science lead were read as engineering.
3. **AI in the title, not in the job (1 of 7).** An "AI Native Engineer" is a software role.
4. **Two misses.** "Senior AI Software Engineer, AI Enablement" was read as tooling, and "Lead Data Engineer" was read as a manager. "Lead" is ambiguous in both directions.

## What I would change next

Tighten the prompt on pattern 1 (no stated level means not senior) and say plainly that "Lead" is a hands on level, then re-label a fresh 60 so the fix is not tuned to this set. I did not do that before submitting, because changing the prompt after seeing these labels and reporting the same labels would flatter the result. A second step would be to classify each ad twice and send disagreements to a human.

Run it yourself: `npm run eval`, or `GET /api/evals` on the deployed app.
