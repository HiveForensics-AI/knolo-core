# VS Code and GitHub Copilot

MCP server settings for Visual Studio Code and GitHub Copilot Chat agent mode
([VS Code MCP docs](https://code.visualstudio.com/docs/copilot/customization/mcp-servers)).
The server runs over stdio and does not need an API key.

## Configuration

Copy [`mcp.json`](mcp.json) to `.vscode/mcp.json` at the root of the workspace
that should reach the image, or add the same `knolo` entry with **MCP: Add
Server**:

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "knoloConfigPath",
      "description": "Absolute path of knolo-mcp.json. A missing file fails closed.",
      "default": "${workspaceFolder}/knolo-mcp.json"
    }
  ],
  "servers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "${input:knoloConfigPath}"]
    }
  }
}
```

VS Code asks for the `knoloConfigPath` value when it starts the server and
caches the answer. Enter the absolute path of a Knolo MCP config that points at
a pinned local Knowledge Image. A missing, relative, or invalid path fails
closed. `npx` and Node 20+ must be on the `PATH` VS Code uses. The server does
not listen on a port.

`.vscode/mcp.json` is a workspace file, and this repository ignores `.vscode/`,
so keep the committed copy in [`examples/vscode`](.) and copy it into your own
workspace. For a user-level server, add the same `servers.knolo` entry under
the `mcp` key in your VS Code `settings.json` instead.

Server ids are unique per file; **MCP: List Servers** shows `knolo` and its
state, and **MCP: Start Server** / **MCP: Stop Server** control it. The
extension host starts stdio servers it is allowed to run, so review the entry
before you start it.

## Tool use

In Copilot Chat agent mode the tools appear as `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`, and the agent decides when to call them
through the tool picker and its approval settings. VS Code also exposes MCP
tools as `#knolo_search`-style chat references. The model stays the host's; the
server does not call a model.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/vscode/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, including that the `--config` value is a
`${input:...}` reference with a declared `promptString` input, mounts the
pinned demo image in [`examples/glama`](../glama/README.md) with a temporary
`knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, and
`knolo_search` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not call
`npx`, `code`, or the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [VS Code integration](../../docs/integrations/vscode.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
