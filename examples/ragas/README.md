# Does a shorter search still find the right document first?

A support agent can read one card before it answers. Two cards describe
a duplex roller check. A third lists inventory. Rewriting `duplex roller check`
as `roller` brings back exactly the same set of cards, with inventory first.

This example evaluates **the order the agent actually sees**. It uses
`@knolo/tools` to search a pinned V5 image and replay each query receipt.
Ragas scores the object IDs at three read budgets. No model, API key,
server or embedding index is needed.

## Run from the repository root

Use Node 20 or 22 and Python 3.12. Install the dependencies once. The
Python packages stay in a separate environment.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
python3.12 -m venv .venv-ragas
.venv-ragas/bin/python -m pip install -r examples/ragas/requirements.txt
.venv-ragas/bin/python examples/ragas/smoke.py
```

Only the last command is needed for an offline rerun. On Windows, use
`py -3.12` to create the environment and `.venv-ragas\Scripts\python.exe`
in place of `.venv-ragas/bin/python`.

The smoke test prints JSON to stdout. It passes when it detects the
regression shown below. Each cell is **ID precision / ID recall**.
Precision divides relevant hits by the number actually returned up to
the budget. Recall divides by the two relevant cards.

| Search              | Match   | First card | First two | All three |
| ------------------- | ------- | ---------- | --------- | --------- |
| duplex roller check | all     | 1 / 0.5    | 1 / 1     | ⅔ / 1     |
| roller              | all     | 0 / 0      | 0.5 / 0.5 | ⅔ / 1     |
| roller ultrasonic   | partial | 0 / 0      | 0.5 / 0.5 | ⅔ / 1     |
| ultrasonic          | none    | null / 0   | null / 0  | null / 0  |

For an agent that reads one or two cards, keep the longer query. At three
cards the ID metrics tie. Even there the example rejects the partial
fallback, which missed the word `ultrasonic`. A search with zero hits has
undefined precision.

## Evaluate another rewrite

1. In the host, pick **one** mount, its expected state root and the caller
   from trusted configuration. Label the relevant object IDs for that
   revision independently of either search. The example maps the two
   procedure filenames to IDs before issuing a query.
2. Call `verifiedRanking(service, caller, { imageId, stateRoot }, query, limit)`
   from [ranking.mjs](ranking.mjs) for each wording. Pass the returned
   objects directly to the evaluator. Keep the original hit order.
3. In Python, build `gold` with `imageId`, `stateRoot` and a nonempty list of
   `reference_context_ids`. Call `await score_at(gold, ranking, k)` from
   [rank_eval.py](rank_eval.py) with a positive `k` up to the requested
   search limit. Choose the budget your agent uses. The sample rule in
   [smoke.py](smoke.py) requires an all-terms match and no loss on either
   metric at that budget.

[fixture.mjs](fixture.mjs) also runs each smaller limit against the service.
It checks all twelve ordered results, then replaces the temporary image
and checks that verification fails. It removes its own temporary files.
Only IDs, revision, match mode and depth cross into Python. The fixture
keeps the query text, excerpts and audit records local to the Node process
and its temporary directory.

The Python input is a measurement from a trusted local host. Retain the
original bundle and image to replay a search elsewhere. The reviewer
supplies the relevance labels. Neither score evaluates the final answer.

The example pins Ragas 0.4.4 for its
[ID precision](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_precision/)
and [ID recall](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_recall/)
classes. This release warns that these imports are deprecated and have
no direct replacement in its collections API. The test disables usage
tracking before importing Ragas.
