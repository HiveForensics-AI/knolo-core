# Qoder

MCP server config for [Qoder](https://qoder.com). The server runs over stdio
and does not need an API key.

## Configuration

Qoder reads MCP servers from the `mcpServers` field of `settings.json`:
`~/.qoder/settings.json` (user level), `<project>/.qoder/settings.json`
(project level, approval required), or `<project>/.mcp.json`. In Qoder IDE,
**Settings → MCP → My Servers → Add** opens the same JSON. The sample is
[`settings.json`](settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Qoder uses. The server
does not listen on a port. Per-request timeout is set in the Qoder MCP server
details, not in this file.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qoder/smoke.mjs
```

`smoke.mjs` validates `settings.json`, mounts the pinned demo image in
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

- [Qoder integration](../../docs/integrations/qoder.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
