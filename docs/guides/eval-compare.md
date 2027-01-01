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
text. Missing results are missing, not correct. Ungraded answers are
excluded from accuracy and counted separately.

`eval compare` fails when the question-set digest does not match. It writes
`comparison.json` and a self-contained `comparison.html` with accuracy,
citation coverage, correct abstentions, wrong answers, ungraded counts, and
per-question improved, regressed, or unchanged results.

## Comparing short labels or exact values

An extract that contains `POSSIBLE` might say `IMPOSSIBLE`. When **both**
systems return short answers instead of passages, use a separate output
directory and opt into whole-answer matching.

```bash
knolo eval compare --questions questions.json --before baseline.json --after after.json --match exact --out ./exact
```

With `--match exact`, the answer must equal the expected answer or one of
the accepted variants after trimming outer whitespace. Case, internal
spaces, signs and punctuation matter. For example, `-5` and `5` differ.
List any other allowed spellings in `acceptedAnswers`. The same rule applies
to both sides. The JSON and HTML reports identify this mode in the note.

Omit the flag to retain the default extractive matching described above.
Manual judgments, abstention handling and citation scoring are unchanged.

Schemas:

- [`knolo-eval-questions-v1.schema.json`](../../schemas/eval/knolo-eval-questions-v1.schema.json)
- [`knolo-eval-results-v1.schema.json`](../../schemas/eval/knolo-eval-results-v1.schema.json)
- [`knolo-eval-comparison-v1.schema.json`](../../schemas/eval/knolo-eval-comparison-v1.schema.json)
