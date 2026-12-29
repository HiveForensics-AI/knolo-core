# CAMEL-AI

[CAMEL-AI](https://docs.camel-ai.org/) can launch the published Knolo MCP server over stdio through `MCPToolkit`. The sample configuration is [`examples/camel-ai/mcp_servers.json`](../../examples/camel-ai/mcp_servers.json). Knolo does not call a model and does not read an API key. The host owns the model.

Pass the JSON config file to `MCPToolkit(config_path="...")`:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP config pointing at a pinned local Knowledge Image. Missing or relative `--config` paths fail closed. `npx` and Node.js 20+ must be on `PATH`. `@knolo/mcp@0.2.5` is the npm release; the server communicates over stdio only and does not open a port.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file so tool arguments cannot override the caller, image, or policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before returning hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

To run the offline Node.js smoke test from a `knolo-core` checkout (verifies config shape, non-zero exit fail-closed checks, stdio MCP tool calls including non-empty `hits`, and `receipt export --redact` + `receipt verify --pack` — without installing `camel-ai`, invoking `npx`, or calling a model):

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/cli
node --test examples/camel-ai/smoke.mjs
```

See the [CAMEL-AI example README](../../examples/camel-ai/README.md) for the async `MCPToolkit` (`await agent.astep(...)`) Python snippet and the [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details.
