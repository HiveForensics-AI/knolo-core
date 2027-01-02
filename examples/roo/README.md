# Roo Code

MCP server config for [Roo Code](https://roocode.com). The server runs over
stdio and does not need an API key.

## Configuration

Roo Code reads MCP server definitions from `.roo/mcp.json` (project) or
`mcp_settings.json` in the extension's global storage (`mcpServers` key). The
project-level sample is [`mcp.json`](mcp.json); save it as `.roo/mcp.json` at
the repository root:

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
      "disabled": false
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Roo Code uses. Save the
file and Roo Code reconnects the server; the MCP servers view shows the
connection state. The server does not listen on a port.

Roo Code starts a project-level `.roo/mcp.json` command when a task starts, so
enable it only in trusted repositories.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/roo/smoke.mjs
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

- [Roo Code integration](../../docs/integrations/roo.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
