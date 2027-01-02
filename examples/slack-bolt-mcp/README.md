# Slack Bolt App

Receipt-backed slash-command and bot handler pattern for [Slack Bolt](https://tools.slack.dev/bolt-js/) querying a pinned local Knolo Knowledge Image via `@knolo/mcp@0.2.6` over stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`slack-knolo-handler.mjs`](slack-knolo-handler.mjs) — ESM helper enforcing an absolute `--config` path and refusing to format a Slack Block Kit reply unless a `qr_` audit receipt ID is present
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating config, Slack Block Kit formatter, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned receipt verification, and fail-closed startup on missing config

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
node examples/slack-bolt-mcp/smoke.mjs
```

No Slack workspace tokens or network connections are required to run `smoke.mjs`.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Slack Bolt App integration](../../docs/integrations/slack-bolt-mcp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
