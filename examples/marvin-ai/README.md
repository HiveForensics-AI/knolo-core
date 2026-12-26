# Marvin AI

Python AI task tool integrating [Marvin](https://askmarvin.ai/) agents with pinned local Knolo Knowledge Images over `@knolo/mcp@0.2.6` stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`marvin_knolo_tool.py`](marvin_knolo_tool.py) — `search_pinned_knolo` tool wrapper and `marvin.Agent` wiring enforcing fail-closed absolute config paths
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating config, Python tool contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned `qr_` receipt match, and fail-closed startup on missing config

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
node examples/marvin-ai/smoke.mjs
```

Runs completely offline with zero network calls or API keys.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Marvin AI integration](../../docs/integrations/marvin-ai.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
