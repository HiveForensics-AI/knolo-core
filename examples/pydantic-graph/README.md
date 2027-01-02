# Pydantic Graph

[Pydantic Graph](https://ai.pydantic.dev/graph/) models agent workflows as
typed Python state machines (`BaseNode`, `Graph`, `GraphRunContext`, `End`).
This example runs a three-node retrieval workflow
(`VerifyImageNode -> SearchKnowledgeNode -> FetchPassageNode -> End`) against
`@knolo/mcp@0.2.7` over stdio, verifying the pinned Knowledge Image and its
on-disk `openclaw-knolo-query-v1` receipt before returning the authorized
passage. Knolo does not call a model, does not open a port, and does not read
model API keys.

## Files

- [`mcp-config.json`](mcp-config.json) - Stdio MCP configuration pinning
  `@knolo/mcp@0.2.7` with `/absolute/knolo-mcp.json`.
- [`requirements.txt`](requirements.txt) - Verified Python pins
  (`pydantic-graph==2.85.0`, `mcp==1.29.0`).
- [`graph.py`](graph.py) - Typed Python state machine driving `knolo_status`,
  `knolo_verify`, `knolo_search`, and `knolo_get` over stdio MCP.
- [`smoke.py`](smoke.py) - Offline Python smoke test verifying the state
  machine, input guards, receipt files, and fail-closed tamper/audit checks.
- [`smoke.mjs`](smoke.mjs) - Offline Node.js (`node:test`) smoke test verifying
  the pinned config, requirements pins, and full stdio MCP session.

## Setup

1. Install Python dependencies (Python 3.11+):

```bash
python -m pip install -r examples/pydantic-graph/requirements.txt
```

2. Prepare a `knolo-mcp.json` whose image, policy, and audit directory paths
   are all absolute.
3. Point `KNOLO_MCP_CONFIG` at your absolute `knolo-mcp.json` (or run
   `smoke.py` with no arguments to use the pinned local `examples/glama`
   fixture).

## Tools and receipts

Without a `kar` block, the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt to `auditDir` before
returning hits. A receipt is an integrity check; it does not mean a claim is
proven. A policy denial returns `ACCESS_DENIED`. An unwritable `auditDir`
returns `AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root
mismatch exits with `IMAGE_INVALID` before accepting MCP connections.

## Offline smoke tests

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
python examples/pydantic-graph/smoke.py
node examples/pydantic-graph/smoke.mjs
```

Both smoke scripts run strictly offline with zero network access and zero live
model calls (`modelCalled: false`) against the pinned
[`examples/glama`](../glama/README.md) Knowledge Image.
