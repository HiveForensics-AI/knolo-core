# Prefect ControlFlow

Workflow agent integration connecting [Prefect ControlFlow](https://controlflow.ai/) tasks to a pinned local Knolo Knowledge Image via `@knolo/mcp@0.2.6` over stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo_controlflow.py`](knolo_controlflow.py) — ControlFlow tool wrapper (`knolo_pinned_search_tool`) and `cf.Agent` setup enforcing an absolute `KNOLO_MCP_CONFIG` path
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying the config, Python wrapper contract, live `@knolo/mcp` stdio tool calls (`knolo_status`, `knolo_verify`, `knolo_search`), receipt pin verification, and fail-closed startup on missing config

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
node examples/prefect-controlflow/smoke.mjs
```

No Prefect server, API key, or network call is used during the smoke test.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Prefect ControlFlow integration](../../docs/integrations/prefect-controlflow.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
