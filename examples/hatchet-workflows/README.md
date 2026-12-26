# Hatchet Agent Workflows

Task-queue agent integration for [Hatchet](https://hatchet.run/) workflows querying pinned Knolo Knowledge Images over `@knolo/mcp@0.2.6` stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo-hatchet-task.ts`](knolo-hatchet-task.ts) — TypeScript Hatchet task specification enforcing an absolute `--config` path and pinned `@knolo/mcp@0.2.6` arguments
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying config, task spec contract, live `@knolo/mcp` stdio tool calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned audit receipt, and fail-closed startup on missing config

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
node examples/hatchet-workflows/smoke.mjs
```

Runs completely offline with no Hatchet engine connection required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Hatchet Agent Workflows integration](../../docs/integrations/hatchet-workflows.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
