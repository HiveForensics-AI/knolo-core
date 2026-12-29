# Tabnine

MCP server config for Tabnine Agent. The server runs over stdio and does not need
an API key.

## Configuration

Tabnine reads MCP servers from `.tabnine/mcp_servers.json` in the project root, or `~/.tabnine/mcp_servers.json` for all projects. Tabnine only reads these files while a workspace folder is open; a `url` field would mean a remote server, this example is local stdio. The sample is
[`.tabnine/mcp_servers.json`](.tabnine/mcp_servers.json); copy it into place, or merge the `mcpServers.knolo`
entry into your existing file:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Tabnine uses. The
server does not listen on a port.

Do not pre-approve Knolo tools: `knolo_search` writes a query receipt to the
audit directory, so each call should ask for approval first.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/tabnine/smoke.mjs
```

`smoke.mjs` validates `.tabnine/mcp_servers.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not
contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Tabnine integration](../../docs/integrations/tabnine.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [Tabnine MCP documentation](https://connector.zone/clients/tabnine/)

---

## License

Apache-2.0
