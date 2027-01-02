# Void Editor

MCP stdio server configuration for [Void Editor](https://voideditor.com/) (open-source AI code editor). The server mounts pinned local Knowledge Images read-only over stdio with no API keys and no listening port.

## Configuration

In Void Editor, open **Settings -> MCP -> Add MCP Server** (or edit your Void MCP config file directly) and paste [`mcp_config.json`](mcp_config.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your `knolo-mcp.json` pinning one or more `.v5` Knowledge Images by `sha256`, `stateRoot`, and `policyPath`. Missing or relative paths fail closed. Ensure Node.js 20+ and `npx` are on Void's `PATH`.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/void-editor/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search` over stdio, verifies that a `qr_` audit receipt matching the image pin is written to `auditDir`, and confirms a missing config fails closed. No network calls are made.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Void Editor integration](../../docs/integrations/void-editor.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
