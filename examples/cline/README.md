# Cline

MCP server config for [Cline](https://cline.bot). The server runs over stdio and
does not need an API key.

## Configuration

Cline reads MCP servers from `cline_mcp_settings.json`, which you can open from
the **MCP Servers** panel with **Configure MCP Servers**:

- macOS: `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`
- Windows: `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json`
- Linux: `~/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`

The sample is [`cline_mcp_settings.json`](cline_mcp_settings.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Cline uses. The server
does not listen on a port.

Cline asks for approval on each tool call unless you add the tools to
`autoApprove`. The server is read-only, so approving `knolo_search` and
`knolo_get` does not let the agent write knowledge or change pins.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```

`smoke.mjs` validates `cline_mcp_settings.json`, mounts the pinned demo image in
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

- [Cline integration](../../docs/integrations/cline.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [Cline install guide](../../packages/mcp/llms-install.md) for the image pins

---

## License

Apache-2.0
