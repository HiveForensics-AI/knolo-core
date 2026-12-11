# Roo Code MCP example

This directory contains a project `.roo/mcp.json` configuration for Roo Code
plus an offline stdio smoke test against the pinned fixture image
[`../glama/demo.v5`](../glama/demo.v5).

See [Roo Code integration](../../docs/integrations/roo-code.md) for setup notes.

A receipt is an integrity check. It does not mean a claim is proven.

## Usage

1. Copy `.roo/mcp.json` into your project's `.roo/mcp.json` (or merge
   `mcpServers.knolo` into your global Roo Code MCP settings).
2. Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned
   Knolo MCP config file.

## Offline smoke test

From the repository root after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/roo/smoke.mjs
```
