# windsurf

MCP server config for [Windsurf](https://windsurf.com). The server runs
over stdio and does not need an API key.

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

Windsurf reads MCP servers from a global config or from the workspace:

- Global: `~/.codeium/windsurf/mcp_config.json`
  (Windows: `%USERPROFILE%\.codeium\windsurf\mcp_config.json`)
- Workspace: `.windsurf/mcp.json` in the project root

Merge the `mcpServers.knolo` entry from
[`mcp_config.json`](mcp_config.json) into that file, or open Cascade,
choose the MCP settings action, and edit the JSON it opens. Refresh the
MCP servers afterwards so Cascade picks up the change.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

`node examples/windsurf/smoke.mjs` writes an absolute config for the
pinned demo image in [`examples/glama`](../glama/README.md) and starts the
workspace server with the same `--config` shape. It does not call `npx`
and it does not listen on a port.

## Related

- [Windsurf integration](../../docs/integrations/windsurf.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
