# Trae

MCP server config for [Trae](https://www.trae.ai). The server runs over stdio
and does not need an API key.

## Configuration

Trae reads project MCP servers from `.trae/mcp.json` in the project root
(enable **Project MCP** under **Settings → MCP** first, and only in a
workspace you trust), or global servers added under **Settings → MCP → Add →
Create Manually**. The sample is [`mcp.json`](mcp.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "env": {
        "START_MCP_TIMEOUT_MS": "30000",
        "RUN_MCP_TIMEOUT_MS": "60000"
      }
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. Trae requires `command` to contain no spaces and `env` values
to be strings; the timeouts above are milliseconds. `npx` and Node 20+ must
be on the `PATH` Trae uses. The server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/trae/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio,
confirms a `qr_` receipt file is written to `auditDir`, and confirms that a
missing config fails closed. It does not call `npx` and does not contact the
network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Trae integration](../../docs/integrations/trae.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
