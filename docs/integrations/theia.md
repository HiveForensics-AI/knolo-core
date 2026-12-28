# Eclipse Theia AI

Theia AI can start `@knolo/mcp@0.2.6` as a local stdio MCP server. The configuration example is [`examples/theia/mcp.json`](../../examples/theia/mcp.json). Knolo does not call a model or read an API key; the host owns the model.

Theia's `@theia/ai-mcp` extension uses the `ai-features.mcp.mcpServers` preference map. Add the sample block in Preferences under **MCP Servers Configuration** (available with `@theia/mcp-ui`) or merge it into the settings JSON:

```json
{
  "ai-features.mcp.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"],
      "autostart": true
    }
  }
}
```

Replace the config path with an absolute path to your `knolo-mcp.json`. A missing or relative path fails closed. `npx` and Node.js 20+ must be on Theia's `PATH`. The server uses stdio only and does not listen on a port.

Without a `kar` block, the server provides `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Configured KAR mounts add `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and audit settings remain in the config file; tool arguments cannot set the caller or change the mounted image. Search writes a receipt before returning hits, and an unavailable audit directory fails closed. A receipt is an integrity check. It does not mean a claim is proven.

The offline stdio smoke test is [`examples/theia/smoke.mjs`](../../examples/theia/smoke.mjs). From the repo root, build `@knolo/core` and `@knolo/mcp`, then run `node examples/theia/smoke.mjs`. It checks the settings shape, MCP initialization, tool discovery, status, a receipt-bearing search, and missing-config failure without launching Theia or accessing the network.

See the [Theia example README](../../examples/theia/README.md) and the [`@knolo/mcp` README](../../packages/mcp/README.md) for the server config details.
