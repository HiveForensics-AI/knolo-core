# Composio Tool Router

Local stdio MCP tool-router integration for [Composio](https://composio.dev/) agents mounting a pinned Knolo Knowledge Image via `@knolo/mcp@0.2.6`.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`composio_knolo_router.py`](composio_knolo_router.py) — Python router entry builder and read-only tool allowlist wrapper (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`)
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying config, Python adapter contract, live `@knolo/mcp` stdio calls, pinned `qr_` receipt match, and fail-closed startup on missing config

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
node examples/composio/smoke.mjs
```

No Composio API key or network call is required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Composio Tool Router integration](../../docs/integrations/composio.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
