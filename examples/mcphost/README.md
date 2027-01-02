# Knolo MCP for mcphost

Connect [mcphost](https://github.com/mark3labs/mcphost) to local, cryptographically pinned Knolo V5 Knowledge Images over stdio MCP.

## Setup

1. Build or export a pinned Knolo V5 Knowledge Image and generate `knolo-mcp.json` using `knolo mount add`.
2. Run `mcphost --config examples/mcphost/mcphost.json` after replacing `/ABSOLUTE/PATH/TO/knolo-mcp.json` with your absolute config path.
3. Verify the tool list shows `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

## Offline Smoke Test

Run the end-to-end offline stdio smoke test (validates the host config, builds a V5 image, launches `@knolo/mcp`, executes `knolo_search`, exports and verifies a receipt, and confirms 1-bit tamper fails closed):

```bash
node examples/mcphost/smoke.mjs
```
