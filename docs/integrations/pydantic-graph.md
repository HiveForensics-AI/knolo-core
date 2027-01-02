# Pydantic Graph

Pydantic Graph models multi-step agent execution as typed Python state-machine
nodes (`BaseNode`, `Graph`, `GraphRunContext`, `End`). You can wire a
deterministic retrieval gate into a Pydantic Graph workflow by launching
`@knolo/mcp@0.2.7` over stdio and transitioning through
`VerifyImageNode -> SearchKnowledgeNode -> FetchPassageNode -> End`. The
runnable example lives in
[`examples/pydantic-graph`](../../examples/pydantic-graph/README.md), with the
workflow graph in
[`examples/pydantic-graph/graph.py`](../../examples/pydantic-graph/graph.py)
and stdio config in
[`examples/pydantic-graph/mcp-config.json`](../../examples/pydantic-graph/mcp-config.json).
Knolo does not call a model and does not read model API keys.

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.7` is the pinned npm release. Image hashes, state roots, policy
paths, and the audit directory remain in `knolo-mcp.json`. Tool arguments
cannot change the caller, image, or policy. A missing or relative `--config`
path fails closed. A hash, state-root, or policy-root mismatch exits with
`IMAGE_INVALID` before the MCP session starts.

## Tools and receipts

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before returning
hits. `SearchKnowledgeNode` verifies the on-disk `qr_` receipt file before
transitioning to `FetchPassageNode` (`knolo_get`).

A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. A
policy denial returns `ACCESS_DENIED`. An unwritable `auditDir` returns
`AUDIT_UNAVAILABLE` and no hits.

## Offline smoke tests

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
python examples/pydantic-graph/smoke.py
node examples/pydantic-graph/smoke.mjs
```

Both tests run strictly offline against the pinned `examples/glama` Knowledge
Image and confirm fail-closed rejection on missing config, relative config,
tampered `sha256`, tampered `stateRoot`, tampered image bytes, and unwritable
`auditDir`.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
