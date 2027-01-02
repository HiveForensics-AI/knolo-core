# Official PHP MCP SDK

Stdio MCP client integration for the [Official PHP MCP SDK (`modelcontextprotocol/php-sdk`)](https://github.com/modelcontextprotocol/php-sdk) connecting PHP/Laravel/Symfony assistants to a pinned local Knolo Knowledge Image via `@knolo/mcp@0.2.6`.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo_mcp_client.php`](knolo_mcp_client.php) — strict PHP 8+ stdio transport command builder and JSON-RPC request helper enforcing an absolute config path
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying config, PHP client contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned `qr_` audit receipt, and fail-closed startup on missing config

## Configuration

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

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/php-mcp-sdk/smoke.mjs
```

Runs completely offline with no Composer or network calls required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Official PHP MCP SDK integration](../../docs/integrations/php-mcp-sdk.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
