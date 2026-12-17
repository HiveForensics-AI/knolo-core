# Cline

Cline can launch the published Knolo MCP server over stdio. The example is
[`examples/cline/cline_mcp_settings.json`](../../examples/cline/cline_mcp_settings.json).

Add the `mcpServers.knolo` entry to Cline MCP settings:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

To run the offline smoke test:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```

Part of [#294](https://github.com/HiveForensics-AI/knolo-core/issues/294) /
[#302](https://github.com/HiveForensics-AI/knolo-core/issues/302).
