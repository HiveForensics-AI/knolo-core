# VS Code / GitHub Copilot

MCP server config for [VS Code](https://code.visualstudio.com/docs/copilot/chat/mcp-servers)
with GitHub Copilot Chat. The server runs over stdio and does not need an API key.

## Configuration

Copy [`.vscode/mcp.json`](.vscode/mcp.json) into your project's `.vscode/`
folder (or add the `knolo` entry to your existing one):

```json
{
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "-p", "@knolo/mcp@0.2.5", "knolo-mcp", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP
config pointing at a pinned local Knowledge Image (see the
[`@knolo/mcp` README](../../packages/mcp/README.md) for how to write one).
`npx` and Node 20+ must be on the PATH. The `-p @knolo/mcp@0.2.5 knolo-mcp`
form is required because the package's bin name (`knolo-mcp`) differs from
the package name; plain `npx -y @knolo/mcp@0.2.5` fails with
`knolo-mcp: not found`. In VS Code, open `.vscode/mcp.json`
and click **Start** above the `knolo` server, then use Copilot Chat in Agent
mode — the tools appear as `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`.

## Smoke test (offline)

```bash
node examples/vscode/smoke.mjs
```

Validates the `mcp.json` shape, starts the local `@knolo/mcp` server against
the pinned `examples/glama` demo fixture, and checks the MCP
`initialize` + `tools/list` handshake. No network or API key needed.

Receipts are integrity checks, not truth claims.

## License

Apache-2.0
