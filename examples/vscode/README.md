# vscode

MCP server config for [VS Code](https://code.visualstudio.com) and GitHub
Copilot agent mode. The server runs over stdio and does not need an API
key.

## Configuration

VS Code reads workspace MCP servers from `.vscode/mcp.json`. The file in
this example is [`.vscode/mcp.json`](.vscode/mcp.json):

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

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH.

## Install

Copy the `.vscode` folder from this example into your project root, or
create `.vscode/mcp.json` with the contents above. Open the file in VS Code
and choose the Start action above the `knolo` server entry, or open Copilot
Chat in agent mode and refresh the MCP servers. The same `servers` shape
also works in the user-level `mcp.json` (Command Palette: "MCP: Open User
Configuration") to make the server available in every workspace.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

`node examples/vscode/smoke.mjs` writes an absolute config for the
pinned demo image in [`examples/glama`](../glama/README.md) and starts the
workspace server with the same `--config` shape. It does not call `npx`
and it does not listen on a port.

## Related

- [VS Code integration](../../docs/integrations/vscode.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
