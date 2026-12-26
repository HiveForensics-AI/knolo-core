# Dapr Agents

MCP stdio integration for [Dapr Agents](https://docs.dapr.io/developing-applications/dapr-agents/). The server runs locally over stdio against a pinned Knowledge Image without opening a network port or requiring an external vector database.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server spec
- [`dapr_knolo_agent.py`](dapr_knolo_agent.py) — Dapr Agents `MCPClient.connect_stdio` wiring that loads `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying the config, Python adapter contract, live `@knolo/mcp` stdio tool calls, `qr_` audit receipt generation, and fail-closed startup on missing config

## Configuration

Point `KNOLO_MCP_CONFIG` at an absolute path to your `knolo-mcp.json` (which pins each `.v5` image by `sha256`, `stateRoot`, and `policyPath`):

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

Replace `/absolute/knolo-mcp.json` with your absolute config path. A relative or missing path fails closed before serving requests.

```bash
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
python examples/dapr-agents/dapr_knolo_agent.py
```

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/dapr-agents/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json` and `dapr_knolo_agent.py`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, exercises `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search` over stdio, confirms a `qr_` receipt matching the pinned `sha256` and `stateRoot` is written to `auditDir`, and confirms a missing config fails closed. No network calls or API keys are used.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Dapr Agents integration](../../docs/integrations/dapr-agents.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
