# Cloudflare Agents SDK

Pinned Knolo MCP configuration and TypeScript bridge helper for [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) local development (`wrangler dev`) and stdio sidecar gateways.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server definition
- [`knolo-mcp-bridge.ts`](knolo-mcp-bridge.ts) — TypeScript configuration builder locking the read-only Knolo tool allowlist (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`) and enforcing an absolute `--config` path
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating the config and TypeScript bridge contract, mounting the pinned `examples/glama` image via `@knolo/mcp`, running `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search`, checking the `qr_` audit receipt digest/stateRoot, and verifying fail-closed missing-config behavior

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned `knolo-mcp.json`. The Knolo MCP server runs read-only over stdio and writes query receipts locally to `auditDir` without opening a listening port.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cloudflare-agents-sdk/smoke.mjs
```

No Wrangler deployment, network access, or Cloudflare API token is required to run `smoke.mjs`.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Cloudflare Agents SDK integration](../../docs/integrations/cloudflare-agents-sdk.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
