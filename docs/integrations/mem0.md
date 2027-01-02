# Mem0

Agents using [Mem0](https://github.com/mem0ai/mem0) for conversational user
memory can pair Mem0 with read-only pinned Knolo Knowledge Images over stdio
through `@knolo/mcp@0.2.7`. The example files are
[`examples/mem0/mcp-config.json`](../../examples/mem0/mcp-config.json) and
[`examples/mem0/memory-bridge.mjs`](../../examples/mem0/memory-bridge.mjs).
Knolo does not call a model and does not read a Mem0 or model API key. Your
host owns both Mem0 and the model.

[`examples/mem0/mcp-config.json`](../../examples/mem0/mcp-config.json) pins
the stdio command:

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

Separating mutable conversational state (Mem0) from immutable, pinned
authoritative documents (Knolo) lets your agent attach `imageId`, `objectId`,
`stateRoot`, and `qr_` receipt metadata to Mem0 memory records using
`formatKnoloMemoryNote` in `examples/mem0/memory-bridge.mjs`.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in `knolo-mcp.json`. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, an `objectId`, and the image `stateRoot`,
which can be passed to `knolo_get` to retrieve the cited evidence text.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. A hash,
state-root, or policy-root mismatch fails closed before MCP starts. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/mem0/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Mem0 is documented at
https://github.com/mem0ai/mem0.
