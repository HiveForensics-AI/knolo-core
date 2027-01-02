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

Schemas:

- [`knolo-eval-questions-v1.schema.json`](../../schemas/eval/knolo-eval-questions-v1.schema.json)
- [`knolo-eval-results-v1.schema.json`](../../schemas/eval/knolo-eval-results-v1.schema.json)
- [`knolo-eval-comparison-v1.schema.json`](../../schemas/eval/knolo-eval-comparison-v1.schema.json)

## Check the evidence behind a score

A correct grade can come from a copied answer. A faithfully retrieved
passage can also be wrong. Check those two properties separately.

```sh
knolo eval run --questions questions.json --pack skills.v5 --out checked.json --with-evidence
knolo eval compare --questions questions.json --before baseline.json --after checked.json --verify-after skills.v5 --out reviewed
```

Use `--verify-before old.v5` as well to check an earlier Knolo run against
its own image. Supply the question set and images from a trusted source.
An imported baseline needs no Knolo dependencies or receipts unless you
request verification for that side.

- Each result from `--with-evidence` contains a caller-redacted
  [receipt bundle](receipt-bundle.md) and a [v2 binding](verified-answer.md).
  The binding uses the bundle serialized as UTF-8 with two-space JSON
  indentation, original key order and one final LF. Keep the key order.
  The query, policy, retrieved text and source names can be sensitive.
  Review them before sharing. Normal runs omit this extra data.
- A checked side requires one row per question, including abstentions.
  The CLI verifies each receipt in strict mode, checks its query and pin,
  and reads the returned byte ranges from the image to reconstruct the
  answer and ordered source list. It also checks the answer binding.
  Any mismatch stops the comparison before it writes a report.
- JSON and HTML show each verified receipt ID beside the grade. Embedded
  evidence on a side without a verification flag is marked unchecked.
  Raw bundles stay out of the report. A successful check establishes
  consistency with the supplied evidence. It cannot authenticate who
  produced the run, validate manual judgments or prove a claim true.
