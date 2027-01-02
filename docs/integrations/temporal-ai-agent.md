# Temporal Durable AI Agent

[Temporal](https://temporal.io/) AI Agent Workflows can execute pinned Knolo
Knowledge Image lookups inside a Temporal Activity over stdio. Because
Workflows must stay deterministic during event-history replay, all MCP stdio
process I/O lives inside the Activity
[`examples/temporal-ai-agent/knolo-activity.ts`](../../examples/temporal-ai-agent/knolo-activity.ts)
and the stdio server configuration is
[`examples/temporal-ai-agent/mcp_config.json`](../../examples/temporal-ai-agent/mcp_config.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Configure the Activity with an absolute `knoloConfigPath` pointing at your
pinned `knolo-mcp.json`, or use the equivalent `mcpServers.knolo` block:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` the Temporal
Worker uses. `@knolo/mcp@0.2.6` is the npm release. The server does not listen
on a port. There is no remote URL.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/temporal-ai-agent/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
