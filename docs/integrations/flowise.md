# Flowise

Flowise can call the published Knolo MCP server (`@knolo/mcp@0.2.4`) over
stdio using its **Custom MCP** tool node. Knolo does not call a model and does
not read an API key.

## Configuration

Import [`examples/flowise/flow.json`](../../examples/flowise/flow.json) into
Flowise, open the **Custom MCP** node, and set `mcpServerConfig` to:

```json
{
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
}
```

Leave `mcpActions` empty so all exposed tools (`knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`) are loaded. Verification checks the image
pin and policy; a receipt is an integrity check and does not mean a claim is
proven.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` built:

```bash
node --test examples/flowise/smoke.mjs
```
