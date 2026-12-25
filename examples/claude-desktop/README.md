# claude-desktop

MCP server config for **Claude Desktop**. The server runs over stdio and does
not need an API key. The host owns the model.

## Configuration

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
config pointing at a pinned local Knowledge Image. JSON client blocks do not
expand `~` or relative paths, so the path must be absolute. `npx` and Node 20+
must be on the PATH.

## Install

Add the `mcpServers.knolo` block from
[`claude_desktop_config.json`](claude_desktop_config.json) into
`claude_desktop_config.json`:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

Add `knolo` under the existing `mcpServers` key if the file already has one,
keep any other servers untouched, and make sure the file is valid JSON. Quit
and start Claude Desktop again: the server list is read at startup only.

## Smoke

`node examples/claude-desktop/smoke.mjs` validates this config file, writes
an absolute `knolo-mcp.json` for the pinned demo image in
[`examples/glama`](../glama/README.md), starts the stdio server with the same
`--config` shape, and runs `initialize`, `tools/list`, and a `knolo_search`
call that must return a `qr_` receipt id. It does not call `npx`, does not
listen on a port, and does not call a model.

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/claude-desktop/smoke.mjs
```

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [`examples/anythingllm`](../anythingllm/README.md) for another desktop host

---

## License

Apache-2.0
