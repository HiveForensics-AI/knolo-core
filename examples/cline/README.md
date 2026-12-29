# cline

MCP server config for [Cline](https://cline.bot), the VS Code extension.
The server runs over stdio and does not need an API key. This is a local
config example, not a Cline Marketplace submission.

## Configuration

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH.

## Install

Cline reads MCP servers from `cline_mcp_settings.json`. Open the Cline
panel in VS Code, choose the MCP Servers icon, then the Configure tab, and
edit the settings file it opens. The file lives in the VS Code global
storage for the Cline extension, for example:

- macOS: `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`
- Windows: `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json`
- Linux: `~/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`

Merge the `mcpServers.knolo` entry from
[`cline_mcp_settings.json`](cline_mcp_settings.json) into that file and
save. Cline restarts the server when the settings file changes.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

`node examples/cline/smoke.mjs` writes an absolute config for the
pinned demo image in [`examples/glama`](../glama/README.md) and starts the
workspace server with the same `--config` shape. It does not call `npx`
and it does not listen on a port.

## Related

- [Cline integration](../../docs/integrations/cline.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
