# Langfuse

Applications instrumented with [Langfuse](https://langfuse.com/docs)
(OpenTelemetry `@langfuse/otel` or `TOOL` observations) can attach Knolo
`qr_` receipt IDs and pinned `stateRoot` digests to every retrieval span when
running `@knolo/mcp@0.2.7` over stdio. The example files are
[`examples/langfuse/mcp-config.json`](../../examples/langfuse/mcp-config.json)
and [`examples/langfuse/trace-span.mjs`](../../examples/langfuse/trace-span.mjs).
Knolo does not call a model and does not read Langfuse or LLM API keys.

[`examples/langfuse/mcp-config.json`](../../examples/langfuse/mcp-config.json)
pins the stdio command:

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the host `PATH`.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in `knolo-mcp.json`. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. `examples/langfuse/trace-span.mjs` maps the returned hit and persisted
receipt into a Langfuse `TOOL` observation with `knolo.receipt_id`,
`knolo.state_root`, `knolo.object_id`, and `knolo.record_digest` attributes.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. A hash,
state-root, or policy-root mismatch fails closed before MCP starts. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/langfuse/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Langfuse MCP tracing is
documented at https://langfuse.com/docs.
