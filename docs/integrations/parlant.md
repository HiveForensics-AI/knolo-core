# Parlant

Parlant can query a pinned local Knolo Knowledge Image through the published
`@knolo/mcp` stdio server. The example config and Python stdio bridge live in
[`examples/parlant`](../../examples/parlant/README.md). Knolo does not call a
model and does not read an API key. Parlant owns the model, sessions, and
behavioral guidelines.

## MCP server configuration

Point your MCP client or Parlant tool bridge at [`examples/parlant/mcp.json`](../../examples/parlant/mcp.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with an absolute path to a `knolo-mcp.json`
file pinning the local Knowledge Image (`sha256` and `stateRoot`),
`policyPath`, and `auditDir`. A missing or relative config path fails closed.
`npx` and Node 20+ must be on `PATH`. `@knolo/mcp@0.2.6` is the npm release.
The server runs over stdio and does not listen on a network port.

## Guideline-enforced retrieval

[`examples/parlant/tool_bridge.py`](../../examples/parlant/tool_bridge.py)
wraps `knolo_search` and `knolo_get` over stdio for Parlant `@p.tool`
registration so behavioral guidelines can require grounded lookup and receipt
capture before answering policy or operational questions.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
caller identity (`agentId`), policy, and `auditDir` stay in `knolo-mcp.json`;
tool arguments cannot override them.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before returning
hits. Each hit carries an `objectId` and the image `stateRoot`. An unwritable
`auditDir` fails closed with `AUDIT_UNAVAILABLE` and returns no hits.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/parlant/smoke.mjs
```

The smoke validates `mcp.json`, checks fail-closed refusal for missing configs
and unlisted `agentId` values, exercises `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get` against
[`examples/glama`](../../examples/glama/README.md), and runs `tool_bridge.py`
end-to-end when Python 3 is installed.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Parlant is documented at
https://github.com/emcie-co/parlant.
