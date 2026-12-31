# Replay a retrieval from MLflow

A support bot always answers “30 days.” Did it retrieve the enterprise policy
that says so? Run the same answer through four different searches, then inspect
which object and byte range each trace can account for.

## Run locally

From the repository root with Node.js 22.13+ and Python 3.12, use a fresh
Python environment. The example uses the current workspace builds.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/mlflow/requirements.txt
python examples/mlflow/smoke.py
```

After installation, the smoke runs offline. It starts two local MCP servers over
stdio, uses SQLite, and needs no model, tracking server or credentials. It
removes its temporary files at exit. On success it prints the following results.

```json
{
  "bad-rewrite": "different_source",
  "changed-policy": "different_release",
  "miss": "no_hit",
  "original": "expected_source"
}
```

The smoke also pairs one search with the other search’s results. It must reject
that pairing even though both receipts replay successfully on the same image.

See the [MLflow integration guide](../../docs/integrations/mlflow.md) for the
trace fields, the feedback rules and how to adapt the two calls in
[`evidence.py`](evidence.py).
