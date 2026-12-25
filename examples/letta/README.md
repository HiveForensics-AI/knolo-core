# letta

Minimal [Letta](https://github.com/letta-ai/letta) Agent SDK example that
gives one session the published Knolo MCP server as tools. The SDK owns the
model: this example makes no model call by itself and does not read an API
key. The smoke test wires the same `mcpServers.knolo` entry through the
SDK's MCP `stdio_client`, calls `knolo_search` on a pinned demo image, and
checks that the reply carries a `qr_` receipt id.

## Configuration

The `mcpServers` block for a Letta Agent SDK session; the same JSON lives in
[`settings.json`](settings.json):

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
config pointing at a pinned local Knowledge Image. The path must be
absolute. `npx` and Node 20+ must be on the PATH.

## Where the entry goes

Letta Agent SDK clients accept a per-session `mcpServers` map with stdio,
Streamable HTTP and SSE servers. The exact host-side API differs between
SDK versions (`python` / TypeScript clients, `letta run`, ADE): pass the
`mcpServers.knolo` object above to the session's MCP configuration. This
example ships only the config and a model-free smoke, not a host recipe.

## Smoke

`node examples/letta/smoke.mjs` validates `settings.json`, writes an
absolute `knolo-mcp.json` for the pinned demo image in
[`examples/glama`](../glama/README.md), starts the workspace stdio server,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search`,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It uses only Node built-ins. It does not call
`npx`, does not contact the network, and does not call a model.

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/letta/smoke.mjs
```

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Related

- [Letta integration](../../docs/integrations/letta.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
