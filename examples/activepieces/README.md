# Activepieces

Automation-host MCP stdio integration for [Activepieces](https://www.activepieces.com/) AI flows. Runs `@knolo/mcp@0.2.6` locally over stdio against a pinned Knowledge Image with zero listening sockets and cryptographic `qr_` audit receipts.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo-piece.ts`](knolo-piece.ts) — TypeScript Activepieces MCP piece descriptor enforcing an absolute `--config` path and read-only tool allowlist
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating config, piece descriptor, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned audit receipt, and fail-closed missing-config check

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
node examples/activepieces/smoke.mjs
```

No Activepieces server, cloud token, or network connection is required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Activepieces integration](../../docs/integrations/activepieces.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
