# RAGFlow

RAGFlow can call Knolo tools from RAGFlow Agents when Knolo's pinned stdio MCP
server is fronted by a local loopback-only Streamable HTTP bridge. The example
files are in [`examples/ragflow`](../../examples/ragflow/README.md). Knolo does
not call a model and does not read an API key. RAGFlow owns the model.

RAGFlow's external MCP client (**User Settings -> MCP**) supports Streamable
HTTP (`streamable-http`, recommended) and SSE (`sse`) endpoints and does not
launch `stdio` servers directly. `@knolo/mcp@0.2.7` speaks stdio only and does
not listen on a port.

[`examples/ragflow/mcp-server.json`](../../examples/ragflow/mcp-server.json)
records the pinned stdio command:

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

[`examples/ragflow/ragflow-import.json`](../../examples/ragflow/ragflow-import.json)
records the matching RAGFlow **Import JSON** block for a loopback bridge:

```json
{
  "mcpServers": {
    "knolo": {
      "type": "streamable-http",
      "url": "http://127.0.0.1:9382/mcp",
      "headers": {
        "Authorization": "Bearer REPLACE_WITH_LOCAL_BRIDGE_TOKEN"
      }
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image, and replace
`REPLACE_WITH_LOCAL_BRIDGE_TOKEN` with a private local token configured on your
loopback bridge. A missing or relative config path fails closed. Bind any local
bridge to `127.0.0.1` (or an unexposed private Docker Compose network) with
bearer authentication enabled. Do not expose an unauthenticated bridge on
`0.0.0.0`. `npx` and Node 20+ must be on the `PATH` used to start the server.
`@knolo/mcp@0.2.7` is the npm release. This repository does not open a port or
ship a proxy process.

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
node examples/ragflow/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). RAGFlow MCP configuration
is documented at https://ragflow.io/docs/dev/mcp.
