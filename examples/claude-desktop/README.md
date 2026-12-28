# Claude Desktop

MCP server config for [Claude Desktop](https://claude.ai/download). The server
runs locally over stdio and does not need an API key.

## Configuration

Claude Desktop reads MCP server definitions from:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

The sample is [`claude_desktop_config.json`](claude_desktop_config.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing config, a relative
path, or a mismatched `sha256` / `stateRoot` pin fails closed before serving.
`npx` and Node 20+ must be on the `PATH` Claude Desktop uses (on macOS, GUI apps
may need a full path to `npx` if Node is managed by `nvm` or `fnm`). Restart
Claude Desktop after editing the file. The server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/claude-desktop/smoke.mjs
```

`smoke.mjs` validates `claude_desktop_config.json`, confirms a missing config
and a mismatched `sha256` pin both fail closed before serving, mounts the pinned
demo image in [`examples/glama`](../glama/README.md) with a temporary
`knolo-mcp.json`, drives `initialize`, `tools/list`, `knolo_status`,
`knolo_search`, `knolo_verify`, and `knolo_get` over stdio, and runs
`knolo receipt export --redact`, `knolo receipt verify`, and
`knolo receipt cite` against the generated `qr_` receipt. It does not call `npx`
and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Claude Desktop integration](../../docs/integrations/claude-desktop.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
