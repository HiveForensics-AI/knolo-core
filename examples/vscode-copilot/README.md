# VS Code / GitHub Copilot

MCP server config for [VS Code](https://code.visualstudio.com/) and GitHub Copilot Chat.
The server runs over stdio and does not need an API key.

## Configuration

VS Code reads MCP server definitions from `.vscode/mcp.json` in a workspace
(or the user-level MCP settings). The sample is [`mcp.json`](mcp.json):

```json
{
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` VS Code uses. The
server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/vscode-copilot/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over
stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not
contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [VS Code / GitHub Copilot integration](../../docs/integrations/vscode-copilot.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
