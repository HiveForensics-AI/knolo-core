# Kestra AI Flows

Orchestrator integration for [Kestra](https://kestra.io/) AI Agent flows using `StdioMcpClient` to mount a pinned local Knolo Knowledge Image via `@knolo/mcp@0.2.6`.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo_ai_flow.yaml`](knolo_ai_flow.yaml) — Kestra flow definition configuring `io.kestra.plugin.ai.tool.StdioMcpClient` with pinned `@knolo/mcp@0.2.6` and explicit `--config` input
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating config, Kestra flow YAML, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), pinned audit receipt, and fail-closed startup on missing config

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

Import [`knolo_ai_flow.yaml`](knolo_ai_flow.yaml) into your Kestra namespace and set `knolo_config_path` to the absolute path of your pinned `knolo-mcp.json`.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/kestra-ai/smoke.mjs
```

Runs completely offline with no Kestra server required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Kestra AI Flows integration](../../docs/integrations/kestra-ai.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
