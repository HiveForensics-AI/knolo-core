# Evaluation compare

`knolo eval` runs one fixed question set and compares two result files.
Measurements apply only to the supplied question set. They are not a claim
of statistical significance or legal compliance.

```bash
knolo eval run --questions questions.json --pack ./skills.v5 --out after.json
knolo eval compare --questions questions.json --before baseline.json --after after.json --out ./compare
```

The question set uses `knolo-eval-questions-v1`. Each question has a stable
id, the question text, an expected answer or accepted variants, expected
sources, and whether the correct behavior is to abstain.

`eval run` searches the local pack, records an extractive answer or an
abstention, and writes `knolo-eval-results-v1`. Default runs stay local and
do not call a model. A baseline system can be compared by importing a
matching results file.

Scoring is deterministic:

- correct
- wrong
- correct abstention
- missed answer
- unsupported answer
- missing
- ungraded

Normalized exact match and accepted variants are used first. An extractive
passage also counts as correct when it contains the expected or accepted
text. Missing results are reported as missing and count against accuracy.
Accuracy is the number of correct answers and correct abstentions divided
by all questions except those explicitly graded as ungraded. Ungraded
answers are counted separately.

`eval compare` fails when the question-set digest does not match. It writes
`comparison.json` and a self-contained `comparison.html` with accuracy,
citation coverage, correct abstentions, wrong answers, ungraded counts, and
per-question improved, regressed, or unchanged results.

Schemas:

- [`knolo-eval-questions-v1.schema.json`](../../schemas/eval/knolo-eval-questions-v1.schema.json)
- [`knolo-eval-results-v1.schema.json`](../../schemas/eval/knolo-eval-results-v1.schema.json)
- [`knolo-eval-comparison-v1.schema.json`](../../schemas/eval/knolo-eval-comparison-v1.schema.json)
