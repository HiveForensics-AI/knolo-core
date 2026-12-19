# Roo Code

MCP server config for [Roo Code](https://roocode.com). The server runs over
stdio and does not need an API key.

## Configuration

Roo Code reads project-scoped MCP server definitions from `.roo/mcp.json` (or
from global MCP settings via **Roo Code -> MCP Servers -> Edit Global MCP**).
The sample is [`mcp.json`](mcp.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.4",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "alwaysAllow": ["knolo_status", "knolo_verify"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Roo Code uses. The
server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/roo/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned fixture image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, `knolo_verify`,
`knolo_search`, and `knolo_get` over stdio, confirms a `qr_` receipt file is
written to `auditDir`, and confirms that a missing config fails closed. It
does not call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Roo Code integration](../../docs/integrations/roo-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
