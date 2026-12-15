# Knolo MCP for 5ire

Connect [5ire](https://5ire.app/) to local, cryptographically pinned Knolo V5 Knowledge Images over stdio MCP.

## Setup

1. Build or export a pinned Knolo V5 Knowledge Image and generate `knolo-mcp.json` using `knolo mount add`.
2. In 5ire (**Tools -> Local Tools -> Add Tool**), import or copy [`mcp-servers.json`](./mcp-servers.json) and replace `/ABSOLUTE/PATH/TO/knolo-mcp.json` with your absolute config path.
3. Verify the tool list shows `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

## Offline Smoke Test

Run the end-to-end offline stdio smoke test (builds a V5 image, launches `@knolo/mcp`, runs `knolo_status`/`knolo_search`/`knolo_verify`, exports and verifies a receipt, and confirms 1-bit tamper fails closed):

```bash
node examples/5ire/smoke.mjs
```
