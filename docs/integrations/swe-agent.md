# SWE-agent

Autonomous coding runs in [SWE-agent](https://github.com/SWE-agent/SWE-agent)
(and `mini-swe-agent`) execute actions through a bash shell rather than a
built-in YAML MCP client block. This integration provides
[`examples/swe-agent/mcp-config.json`](../../examples/swe-agent/mcp-config.json),
[`examples/swe-agent/knolo-tool.yaml`](../../examples/swe-agent/knolo-tool.yaml),
and a single-shot stdio bridge
[`examples/swe-agent/knolo-query.mjs`](../../examples/swe-agent/knolo-query.mjs)
that spawns `@knolo/mcp@0.2.7` over stdio and prints cited JSON evidence.
Knolo does not call a model and does not read an API key. SWE-agent owns the
model.

[`examples/swe-agent/mcp-config.json`](../../examples/swe-agent/mcp-config.json)
pins the stdio server command:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Set `KNOLO_MCP_CONFIG` in the SWE-agent environment to the absolute path of a
Knolo MCP config pointing at a pinned local Knowledge Image. A missing or
relative path fails closed. `npx` and Node 20+ must be on the environment
`PATH`. `@knolo/mcp@0.2.7` is the npm release. The server does not listen on
a port.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in `knolo-mcp.json`. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, an `objectId`, and the image `stateRoot`,
which `knolo-query.mjs` passes to `knolo_get` to return the cited evidence
text.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. A hash,
state-root, or policy-root mismatch fails closed before MCP starts. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/swe-agent/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). SWE-agent is documented at
https://github.com/SWE-agent/SWE-agent.
