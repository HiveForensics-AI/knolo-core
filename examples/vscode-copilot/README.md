# VS Code / GitHub Copilot MCP example

This directory contains a workspace `.vscode/mcp.json` configuration for VS Code
and GitHub Copilot Chat, plus an offline stdio smoke test against the pinned
fixture image [`../glama/demo.v5`](../glama/demo.v5).

See [VS Code / GitHub Copilot integration](../../docs/integrations/vscode-copilot.md)
for full setup instructions.

A receipt is an integrity check. It does not mean a claim is proven.

## Usage

1. Copy `.vscode/mcp.json` into your workspace's `.vscode/mcp.json` (or user
   MCP settings).
2. Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned
   Knolo MCP config file.

## Offline smoke test

From the repository root after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/vscode-copilot/smoke.mjs
```
