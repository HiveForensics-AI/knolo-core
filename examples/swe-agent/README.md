# SWE-agent

Bash-bridged MCP stdio integration for
[SWE-agent](https://github.com/SWE-agent/SWE-agent) and `mini-swe-agent`.
SWE-agent interacts with environments primarily through a bash shell rather
than a native YAML MCP client block, so this example pairs the pinned stdio
launcher [`mcp-config.json`](mcp-config.json) (`@knolo/mcp@0.2.7`) with a
single-shot CLI wrapper [`knolo-query.mjs`](knolo-query.mjs) and YAML prompt
snippet [`knolo-tool.yaml`](knolo-tool.yaml). Knolo does not call a model and
does not read a model API key. SWE-agent owns the model.

## Configuration

1. [`mcp-config.json`](mcp-config.json) pins `@knolo/mcp@0.2.7`:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

2. Merge [`knolo-tool.yaml`](knolo-tool.yaml) into your SWE-agent config and
   set `KNOLO_MCP_CONFIG` to an absolute path inside the agent environment.
   The agent runs:

```bash
node examples/swe-agent/knolo-query.mjs --query "enterprise refunds" --limit 3
```

A missing or relative `KNOLO_MCP_CONFIG` fails closed. `npx` and Node 20+
must be on the environment `PATH`. The server does not listen on a port.

## Smoke Test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/swe-agent/smoke.mjs
```

`smoke.mjs` validates `mcp-config.json` and `knolo-tool.yaml`, tests
`knolo-query.mjs` CLI fail-closed guards (missing/relative env, invalid
`--limit` including `-0`), confirms MCP fail-closed checks (missing config,
relative `--config`, tampered `sha256` pin, tampered image bytes, and
unwritable `auditDir` returning `AUDIT_UNAVAILABLE` with zero hits), and
executes `knolo-query.mjs` offline against workspace
`packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) and
[`examples/glama`](../glama/README.md). It does not call `npx`, does not
contact the network, and does not call a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [SWE-agent integration](../../docs/integrations/swe-agent.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
