# Retrieve Knolo evidence in Microsoft Prompt flow

Use this [Prompt flow](https://github.com/microsoft/promptflow) DAG to retrieve
cited excerpts before a reasoning or review step. The flow exposes one input,
`query`. The local Python node calls `knolo_search` once over MCP stdio and
returns up to four excerpts as `evidence`. A downstream node can consume
`${lookup.output}` directly. The flow needs no model, API key or Azure account.

## Run the smoke test

From the repository root, use Node 24.16 or later and Python 3.11.

```sh
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
python3.11 -m venv .venv
. .venv/bin/activate
python -m pip install -r examples/promptflow-python/requirements.txt
python examples/promptflow-python/smoke.py
```

The smoke test creates a temporary copy of the public support-policy fixture.
It loads the DAG with `Flow.load`, queries both policies and compares each
object ID and root with the audit receipt. It also checks empty and unmatched
queries, a relative config path, an incorrect pin and mismatched receipt
metadata. It checks that receipt order does not change the ranking and that
unrelated fields stay out of the flow output.

## Inspect a result

In the same shell, use the [fixture builder](../google_adk_python/prepare-fixture.mjs)
to create a pinned image, a policy and an audit directory.

```sh
export PATH="$PWD/node_modules/.bin:$PATH"
export KNOLO_MCP_CONFIG="$(node examples/google_adk_python/prepare-fixture.mjs)"
export PF_DISABLE_TRACING=true
python - <<'PY'
from promptflow.core import Flow

flow = Flow.load(source="examples/promptflow-python/flow.dag.yaml")
for hit in flow(query="enterprise refunds")["evidence"]:
    print(hit["excerpt"], hit["objectId"], hit["receiptId"])
PY
```

Expect the annual enterprise refund period of 30 days. For your own image,
set `KNOLO_MCP_CONFIG` to an absolute path to a trusted
[Knolo MCP config](../../packages/mcp/README.md). Keep the config outside
the flow inputs. Only pass excerpts on to consumers authorized to read them.

The node rejects empty results and hits without a matching image ID,
receipt ID, state root, plan root and result root in the server response.
Use `<auditDir>/<receiptId>.json` to inspect the full local receipt. Matching
metadata alone does not independently verify a receipt or establish the
truth of an excerpt.
