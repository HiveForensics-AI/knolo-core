# Home Assistant Assist

Local-first MCP stdio configuration for [Home Assistant Assist](https://www.home-assistant.io/voice_control/) MCP bridges, enabling offline lookup of pinned Knowledge Images (device manuals, wiring diagrams, maintenance checklists) with cryptographic `qr_` audit receipts and zero cloud vector databases.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`assist_mcp_bridge.yaml`](assist_mcp_bridge.yaml) — local Assist sidecar bridge YAML locking read-only Knolo tools (`knolo_status`, `knolo_verify`, `knolo_search`, `knolo_get`)
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating both config files, live `@knolo/mcp` stdio calls, pinned `qr_` audit receipt, and fail-closed startup on missing config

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
node examples/home-assistant-mcp/smoke.mjs
```

Runs completely offline with no Home Assistant instance required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Home Assistant Assist integration](../../docs/integrations/home-assistant-mcp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
