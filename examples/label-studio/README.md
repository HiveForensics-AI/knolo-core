# Review a pickup assistant in Label Studio

At 15:00, a Birch poster order just qualifies for same-day pickup. At 15:01,
the same answer is wrong. Both tasks show the same retrieved cutoff and
share one query receipt. Reviewers judge what the assistant **said**,
not whether a search succeeded.

This offline example connects [Label Studio](https://labelstud.io/guide/predictions)
to `@knolo/tools`. It uses six synthetic orders and a four-entry handbook.
It runs without an LLM, an API key, a Label Studio server or outbound requests.

## Prepare a batch

Run these commands from the repository root with Node 24.16 or later. Choose a fresh batch directory.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/label-studio/demo.mjs prepare desk-batch
```

Expect **6 tasks, 3 predictions**. The command refuses to overwrite an existing directory.

| Case | Retrieved rule | Prediction |
| --- | --- | --- |
| P01 | Birch posters through 15:00, received at 15:00 | Supported |
| P02 | Same rule, received at 15:01 | Contradicted |
| P03 | Harbor posters through 14:00, declined at 14:30 | Supported |
| P04 | Matches the branch but misses the product | None |
| P05 | Two Grove booklet cutoffs disagree | None |
| P06 | No Willow calendar rule | None |

Only the branch and product go into a Knolo query. The adapter searches for
**two** hits. Limiting the search to one would hide the competing Grove rule.
It verifies each receipt and reads the recorded range at its pinned state root.
A prediction requires one complete match and an exact branch/product cutoff.
All times are zero-padded, branch-local times on one working day.

## Review and reconcile

1. In a blank Label Studio project, use the contents of [config.xml](config.xml)
   as the labeling interface. Import **only** `desk-batch/tasks.json`. Keep the
   original batch together on disk. Machine suggestions live under `predictions`.
   The import contains no completed annotations.
2. Review any subset. A reviewer can choose **Insufficient evidence** even
   when a prediction exists. Export the project as [full JSON](https://labelstud.io/guide/export),
   including task data and annotations. JSON_MIN drops required context.
3. Run the audit with the original batch and the exported file.

```sh
node examples/label-studio/demo.mjs audit desk-batch export.json
```

The audit reopens the pinned handbook and replays each local receipt. It
reconstructs the suggestion from the rule and checks that the exported case
ID, order, reply, evidence, receipt and state root still match. It ignores
exported predictions and reviewer identities. Duplicate or unknown cases,
invalid controls and changed evidence stop the audit.

The output has one entry per original case, in original order. Absent,
unreviewed and skipped-only cases stay `pending`. A unanimous verdict is
`agreed`, `overridden` or `reviewed after abstention`. Any disagreement stays
`disputed`, even with a majority. The receipt checks retrieval. It cannot
certify the handbook, the decision or the identity of a reviewer.

## Run the checks without a project

```sh
node --test examples/label-studio/review.test.mjs
```

For the host-side test, use Python 3.12 in a virtual environment. The optional
[Label Studio SDK](https://github.com/HumanSignal/label-studio-sdk) parses
the XML and tasks, rejects an invalid choice and creates synthetic reviews
with the configured Choices control. The test exports them out of order,
omits one case and checks all six outcomes through the same CLI.

```sh
python -m pip install label-studio-sdk==2.1.6
python examples/label-studio/sdk_check.py
```

Both checks use temporary directories and work offline after installation.
The example uses the in-process Knolo service. It does not send an import
or a review to a live project.
