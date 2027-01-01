# Cline MCP example

This directory contains a `cline_mcp_settings.json` snippet for Cline plus an
offline stdio smoke test against the pinned fixture image
[`../glama/demo.v5`](../glama/demo.v5).

See [Cline integration](../../docs/integrations/cline.md) for setup notes.
This example is not a Cline Marketplace submission.

A receipt is an integrity check. It does not mean a claim is proven.

## Usage

1. Merge the `mcpServers.knolo` entry from `cline_mcp_settings.json` into your
   Cline MCP settings file.
2. Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned
   Knolo MCP config file.

## Offline smoke test

From the repository root after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```
