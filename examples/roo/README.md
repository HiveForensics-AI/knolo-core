# roo

MCP server config for [Roo Code](https://roocode.com), the VS Code
extension. The server runs over stdio and does not need an API key.

## Configuration

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"],
      "disabled": false
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH.

## Install

Roo Code reads MCP servers from two places:

- Global: open the Roo Code panel, choose the MCP Servers settings action,
  and edit `mcp_settings.json`. The file lives in the VS Code global
  storage for the Roo Code extension, for example
  `~/Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/mcp_settings.json`
  on macOS (`%APPDATA%\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json`
  on Windows).
- Project: `.roo/mcp.json` in the project root, with the same
  `mcpServers` shape.

Merge the `mcpServers.knolo` entry from
[`mcp_settings.json`](mcp_settings.json) into one of those files and save.
Roo Code restarts the server when the settings file changes.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

`node examples/roo/smoke.mjs` writes an absolute config for the
pinned demo image in [`examples/glama`](../glama/README.md) and starts the
workspace server with the same `--config` shape. It does not call `npx`
and it does not listen on a port.

## Related

- [Roo Code integration](../../docs/integrations/roo-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
