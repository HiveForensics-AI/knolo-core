# VS Code and GitHub Copilot

MCP server config for [Visual Studio Code](https://code.visualstudio.com) and
GitHub Copilot agent mode. The server runs over stdio and does not need an API
key.

## Configuration

VS Code reads workspace MCP server definitions from `.vscode/mcp.json` using
the top-level `servers` key (rather than `mcpServers`). The sample is
[`.vscode/mcp.json`](.vscode/mcp.json):

```json
{
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` VS Code uses. The
server does not listen on a port.

For a user-wide setup instead of a workspace file, open the Command Palette and
run **MCP: Open User Configuration**, then paste the same `servers.knolo`
entry into your user `mcp.json`.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/vscode/smoke.mjs
```

`smoke.mjs` validates `.vscode/mcp.json` against the VS Code / GitHub Copilot
`servers` stdio schema, mounts the pinned fixture image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, `knolo_verify`,
`knolo_search`, and `knolo_get` over stdio, confirms a `qr_` receipt file is
written to `auditDir`, and confirms that a missing config fails closed. It
does not call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [VS Code and GitHub Copilot integration](../../docs/integrations/vscode.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
