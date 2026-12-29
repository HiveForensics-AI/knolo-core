# Rig (0xPlaygrounds/rig)

Rust agents built with [Rig](https://github.com/0xPlaygrounds/rig) can connect
to the published Knolo MCP server over stdio using `rmcp`
(`TokioChildProcess`). The example files are
[`examples/rig/Cargo.toml`](../../examples/rig/Cargo.toml),
[`examples/rig/src/main.rs`](../../examples/rig/src/main.rs), and
[`examples/rig/mcp.json`](../../examples/rig/mcp.json). Knolo does not call a
model and does not read an API key. Your Rig agent owns the model provider.

[`examples/rig/mcp.json`](../../examples/rig/mcp.json) pins the stdio server:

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

Replace `/absolute/knolo-mcp.json` (or set `KNOLO_MCP_CONFIG`) with the
absolute path of a Knolo MCP config pointing at a pinned local Knowledge Image.
A missing or relative path fails closed. `npx` and Node 20+ must be on the
`PATH` inherited by your Rust binary. `@knolo/mcp@0.2.7` is the npm release.
The server does not listen on a port.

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

To run the offline Node smoke test from a `knolo-core` checkout (zero network,
no Rust toolchain required):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/rig/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Rig is documented at
https://github.com/0xPlaygrounds/rig.
