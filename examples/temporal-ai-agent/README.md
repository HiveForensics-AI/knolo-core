# Temporal Durable AI Agent

Durable Activity pattern for invoking a pinned Knolo Knowledge Image from a [Temporal](https://temporal.io/) AI Agent Workflow over `@knolo/mcp@0.2.6` stdio.

Because Temporal Workflows must stay deterministic during event-history replay, all MCP stdio process spawning and querying lives inside a Temporal Activity ([`knolo-activity.ts`](knolo-activity.ts)). The Activity returns the `qr_` receipt identifier and search evidence directly into Workflow History so retries and replays stay auditable against the pinned `.v5` image.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio configuration
- [`knolo-activity.ts`](knolo-activity.ts) — TypeScript Temporal Activity `knoloPinnedSearchActivity` executing fail-closed `knolo_search` lookups
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating the config, Activity export contract, live `@knolo/mcp` stdio server calls (`knolo_status`, `knolo_verify`, `knolo_search`), receipt pin match, and fail-closed startup on missing config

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

Register `knoloPinnedSearchActivity` on your Temporal Worker and pass an absolute `knoloConfigPath` pointing at your pinned `knolo-mcp.json`.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/temporal-ai-agent/smoke.mjs
```

Runs completely offline with no Temporal Server required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Temporal Durable AI Agent integration](../../docs/integrations/temporal-ai-agent.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
