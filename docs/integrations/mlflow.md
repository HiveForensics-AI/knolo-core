# Check a Knolo source in MLflow

A correct answer can hide a retrieval regression. The
[local example](../../examples/mlflow/README.md) fixes the response at 30 days
and changes only the search or the policy. Every search produces a valid query
receipt. Only one returns the passage selected for this test.

| Case           | What the retriever found                                        | Saved `knolo_source` feedback |
| -------------- | --------------------------------------------------------------- | ----------------------------- |
| Original       | The annual enterprise refund window of 30 days                  | `expected_source`             |
| Bad rewrite    | The monthly plan window of 14 days, in the same image           | `different_source`            |
| Miss           | No passage                                                      | `no_hit`                      |
| Changed policy | An updated image with a 21-day window under the same mount name | `different_release`           |

## Record in the host

Call `await trace_search(client, config, image_id, query)` inside an
[MLflow span](https://mlflow.org/docs/latest/genai/tracing/app-instrumentation/manual-tracing/).
The [adapter](../../examples/mlflow/evidence.py) takes an initialized Python
MCP client session, a local config path and one mount. It returns the top
hit list to the host. The `knolo_search` retriever span stores the receipt ID,
mount ID and state root. Each document carries an object ID and a byte range.
The adapter keeps the excerpt and query out of the span.

The host exports the [query bundle](../guides/receipt-bundle.md) alongside the
config while the audit record is still available. Keep that directory private.
Bundles contain query text, and identifiers can link traces to local records.

## Evaluate after the host exits

Read the traces from the experiment with `mlflow.search_traces`. For each trace,
call `assess(trace, directory, images, approved)`. The example expects exactly
one Knolo retrieval per trace. The evaluator uses a local map of state roots to
image paths, so an older trace can still be checked after a new release.

1. Run `knolo receipt verify` with the original image. Require an allowed query
   and a full replay. Compare the recorded mount, receipt ID, state root and
   ordered result ranges to the trace. Missing files, failed verification or
   a mismatched trace stop evaluation.
2. Compare the release and returned ranges to a separately reviewed
   [expectation](../../examples/mlflow/approved.json). A different release
   takes precedence over the passage check. A new release needs review even
   when the mount name stays the same.
3. Log the verdict as code feedback on the retrieval span. Read the assessments
   back from MLflow to check the association.

The expectation pins the annual refund sentence in the
[shared support fixture](../../examples/google_adk_python/prepare-fixture.mjs).
For your own test, choose the expected source and byte range from a reviewed
release before running the candidate. Generating the expectation from the
candidate would also approve its mistakes. A match establishes which passage
was retrieved. It cannot establish that the policy is true or that the answer
used it.
