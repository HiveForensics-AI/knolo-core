# Big-AGI

Local/self-hosted MCP stdio server configuration for [Big-AGI](https://big-agi.com/). Mounts pinned local Knowledge Images read-only via `@knolo/mcp@0.2.6` over stdio with cryptographic `qr_` audit receipts and zero hosted vector databases.

## Configuration

Add the Knolo stdio server from [`mcp_config.json`](mcp_config.json) to your Big-AGI MCP connector configuration:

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned `knolo-mcp.json`. A missing or relative path fails closed before serving requests.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/big-agi/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search` over stdio, checks that the `qr_` receipt matches the image pin, and confirms missing config paths fail closed.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Big-AGI integration](../../docs/integrations/big-agi.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
