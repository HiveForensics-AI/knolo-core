# Trigger.dev

Durable [Trigger.dev](https://trigger.dev/docs) v3/v4 tasks can query a pinned
Knolo Knowledge Image over stdio using `@knolo/mcp@0.2.7`. The example files
are [`examples/trigger-dev/mcp.json`](../../examples/trigger-dev/mcp.json),
[`examples/trigger-dev/knolo-task.mjs`](../../examples/trigger-dev/knolo-task.mjs),
and [`examples/trigger-dev/trigger-task.ts`](../../examples/trigger-dev/trigger-task.ts).
Knolo does not call a model and does not read an API key. Your Trigger.dev
workflow owns any model step.

[`examples/trigger-dev/mcp.json`](../../examples/trigger-dev/mcp.json) pins
the stdio server command:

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

Inside a Trigger.dev v3/v4 worker, set `KNOLO_MCP_CONFIG` to an absolute
in-container path pointing to `knolo-mcp.json`, and ensure the pinned
Knowledge Image, policy file, and writable `auditDir` are mounted at absolute
paths inside the worker container. A missing or relative path fails closed.
`npx` and Node 20+ must be on the worker `PATH`. `@knolo/mcp@0.2.7` is the
npm release. The server does not listen on a port.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in `knolo-mcp.json`. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, an `objectId`, and the image `stateRoot`,
which `knolo-task.mjs` passes to `knolo_get` to retrieve the cited evidence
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
node examples/trigger-dev/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Trigger.dev tasks are
documented at https://trigger.dev/docs.
