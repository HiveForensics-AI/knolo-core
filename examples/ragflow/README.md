# RAGFlow

MCP server configuration for [RAGFlow](https://ragflow.io/docs/dev/mcp).
Knolo exposes a pinned local Knowledge Image over stdio through
`@knolo/mcp@0.2.7`. Knolo does not call a model and does not read a model API
key. The host owns the model.

## Transport and Configuration

RAGFlow registers external MCP servers in **User Settings -> MCP** over
Streamable HTTP (`streamable-http`, recommended) or SSE (`sse`). RAGFlow does
not launch a `stdio` MCP server directly.

This example keeps the two sides explicit:

1. [`mcp-server.json`](mcp-server.json) records the pinned stdio command that
   starts Knolo locally:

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

2. [`ragflow-import.json`](ragflow-import.json) records the RAGFlow **Import
   JSON** block for a local loopback-only stdio-to-Streamable-HTTP bridge:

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image, and replace
`REPLACE_WITH_LOCAL_BRIDGE_TOKEN` with a private local bearer token shared only
with your loopback bridge.

Keep any local stdio-to-HTTP bridge bound to `127.0.0.1` with bearer auth
enabled. Do not expose an unauthenticated bridge on `0.0.0.0`. If RAGFlow runs
in Docker Compose, keep the bridge on the private Compose network, mount the
Knowledge Image, policy, audit directory, and `knolo-mcp.json` into the bridge
container, and use in-container absolute paths. A missing, relative, or
tampered image/config fails closed. This example does not open a port, install
a proxy, or start RAGFlow.

## Smoke Test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/ragflow/smoke.mjs
```

`smoke.mjs` validates `mcp-server.json` and `ragflow-import.json`, confirms
fail-closed startup on a missing config, a relative `--config` path, a tampered
`sha256` pin, and tampered image bytes, and drives the workspace
`packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) server over
stdio against the pinned demo image in [`examples/glama`](../glama/README.md).
It checks `initialize`, `tools/list`, `knolo_status`, `knolo_verify`,
`knolo_search`, `knolo_get` citation retrieval, and the `openclaw-knolo-query-v1`
`qr_` receipt written to `auditDir`. It does not call `npx`, does not contact
the network, and does not call a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [RAGFlow integration](../../docs/integrations/ragflow.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
