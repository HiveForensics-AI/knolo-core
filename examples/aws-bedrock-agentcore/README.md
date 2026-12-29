# AWS Bedrock AgentCore

[AWS Bedrock AgentCore](https://aws.amazon.com/bedrock/agentcore/) can run
local stdio MCP tool servers inside an AgentCore runtime container or gateway
sidecar. This example pins `@knolo/mcp@0.2.7` over stdio and provides a
zero-dependency adapter for validating the target config and wrapping Knolo
tool responses into Bedrock `toolResult` envelopes with receipt provenance.
Knolo does not call Bedrock, does not listen on a port, and does not read AWS
credentials or model API keys.

## Files

- [`mcp-target.json`](mcp-target.json) - AgentCore stdio MCP target config
  pinning `@knolo/mcp@0.2.7` and `/absolute/knolo-mcp.json`.
- [`gateway-adapter.mjs`](gateway-adapter.mjs) - Zero-dependency config
  validator (`validateAgentCoreTargetConfig`) and Bedrock `toolResult` envelope
  builder (`buildAgentCoreToolResult`).
- [`smoke.mjs`](smoke.mjs) - Offline Node.js (`node:test`) smoke test requiring
  no AWS account, no Bedrock calls, and no network access.

## Setup in AWS Bedrock AgentCore

1. Mount or bake your pinned `.v5` Knowledge Image, `policy.json`, writable
   `auditDir`, and `knolo-mcp.json` (all absolute paths) into the AgentCore
   runtime filesystem.
2. Configure the stdio MCP target using [`mcp-target.json`](mcp-target.json),
   replacing `/absolute/knolo-mcp.json` with your absolute config path. A
   missing or relative path fails closed before startup.
3. Let the AgentCore runtime own AWS IAM authentication and Bedrock Converse
   model calls; pass Knolo tool outputs back to the model via
   `buildAgentCoreToolResult(toolUseId, toolName, payload)`.

## Tools and receipts

Without a `kar` block, the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt to `auditDir` before
returning hits. A receipt is an integrity check; it does not mean a claim is
proven. A policy denial returns `ACCESS_DENIED`. An unwritable `auditDir`
returns `AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root
mismatch exits with `IMAGE_INVALID` before accepting MCP connections.

## Offline smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/aws-bedrock-agentcore/smoke.mjs
```

`smoke.mjs` runs strictly offline (`modelCalled: false`) against the pinned
[`examples/glama`](../glama/README.md) Knowledge Image.
