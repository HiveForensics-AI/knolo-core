# Zencoder

Zencoder's documented MCP client can start local stdio servers inside VS Code or JetBrains. For the host-specific configuration, see the [Zencoder MCP configuration guide](https://docs.zencoder.ai/features/mcp-deep-dive). Knolo itself needs no model call, token, listener or remote proxy.

The [Zencoder example](../../examples/zencoder/README.md) provides a settings fragment and a small generator which preflights pinned image bytes and safely produces a JSON fragment without editing the user's IDE settings. Add the `zencoder.mcpServers.knolo` entry to VS Code, or the `knolo` server map entry to JetBrains MCP Servers. Use an absolute config path, with Node 20+ and `npx` available to the editor:

```json
{
  "zencoder.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

A read-only mount exposes `knolo_search`, `knolo_get`, `knolo_verify` and `knolo_status`. Check the pin and policy before treating retrieved evidence as usable; retain the receipt id and follow the [portable receipt workflow](../guides/receipt-bundle.md). The receipt is an integrity check, not a truth claim. Keep the host's MCP tool confirmations enabled.

The [offline smoke](../../examples/zencoder/smoke.mjs) executes the documented host command against a known local fixture, checks a verified search and get and an audit receipt, tests path spaces and duplicate config protection, and verifies invalid pins and missing configs stop startup. It needs the pinned npm package available locally or a first install. It does not install or call Zencoder or a model, and does not assert the IDE's live UI behavior.
