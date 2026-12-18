# LiteLLM Proxy & SDK MCP Integration

Mount a pinned Knolo V5 Knowledge Image in **LiteLLM** (`litellm` Proxy Server or
OpenAI-compatible `/v1/chat/completions` tool-calling loops) over read-only
stdio `@knolo/mcp`, with local audit-receipt export, replay verification, and
citation.

No hosted vector database, API key, or intermediate query proxy is required.

## Files

- `litellm_config.yaml` — LiteLLM Proxy configuration registering `@knolo/mcp`
  under `mcp_servers.knolo` (`stdio` transport) alongside a local model route.
- `bridge.mjs` — Dependency-free `KnoloLiteLLMBridge` and `mcpToolToLiteLLMTool`
  adapter translating `@knolo/mcp` `tools/list` schemas into OpenAI / LiteLLM
  `{ type: "function", function: { ... } }` tool definitions and executing
  `tool_calls` into `role: "tool"` messages.
- `smoke.mjs` — Offline `node:test` integration test (`modelCalled: false`) that
  builds a temporary V5 image with `@knolo/box`, spawns `@knolo/mcp`, runs
  `knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get` through the
  LiteLLM `tool_calls` contract, and verifies the emitted `qr_*` receipt with
  `knolo receipt export --redact`, `knolo receipt verify`, and
  `knolo receipt cite`.

## Run the offline smoke test

From the repository root after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/litellm/smoke.mjs
```

## Run with LiteLLM Proxy

1. Pin a local image into `knolo-mcp.json` (see `docs/guides/pack-share-mount.md`).
2. Start LiteLLM Proxy with `litellm_config.yaml`:

```bash
litellm --config examples/litellm/litellm_config.yaml --port 4000
```

3. Verify any exported query receipt locally:

```bash
npx -y @knolo/cli@6.2.11 receipt verify search.receipt.json --pack skills.v5
npx -y @knolo/cli@6.2.11 receipt cite search.receipt.json --pack skills.v5
```

A receipt is an integrity, authorization, and replay check. It does not mean a
claim is proven.
