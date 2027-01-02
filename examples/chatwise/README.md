# ChatWise

Desktop MCP stdio server configuration for [ChatWise](https://chatwise.app/). Runs `@knolo/mcp@0.2.6` locally over stdio against a pinned Knowledge Image with no API keys and no listening port.

## Configuration

In ChatWise, open **Settings -> Tools (MCP) -> Add Server (stdio)** or import [`mcp_config.json`](mcp_config.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned `knolo-mcp.json`. A missing or relative config path fails closed before serving requests. Ensure Node.js 20+ and `npx` are on the `PATH` visible to ChatWise.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/chatwise/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, exercises `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search` over stdio, confirms a `qr_` audit receipt matching the image pin is written to `auditDir`, and verifies missing configs fail closed.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [ChatWise integration](../../docs/integrations/chatwise.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
