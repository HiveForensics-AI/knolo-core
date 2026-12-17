# VS Code / GitHub Copilot

VS Code and GitHub Copilot Chat can launch the published Knolo MCP server over
stdio. The example is
[`examples/vscode-copilot/mcp.json`](../../examples/vscode-copilot/mcp.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `servers.knolo` entry to `.vscode/mcp.json` in your workspace:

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed.

To run the offline smoke test:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/vscode-copilot/smoke.mjs
```

Part of [#294](https://github.com/HiveForensics-AI/knolo-core/issues/294) /
[#303](https://github.com/HiveForensics-AI/knolo-core/issues/303).
