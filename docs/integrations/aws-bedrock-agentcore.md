# AWS Bedrock AgentCore

AWS Bedrock AgentCore runtimes can host the published Knolo MCP server as a
local stdio tool process alongside an AgentCore agent. The runnable example is
[`examples/aws-bedrock-agentcore`](../../examples/aws-bedrock-agentcore/README.md),
with the stdio target descriptor in
[`examples/aws-bedrock-agentcore/mcp-target.json`](../../examples/aws-bedrock-agentcore/mcp-target.json)
and the validation/envelope helper in
[`examples/aws-bedrock-agentcore/gateway-adapter.mjs`](../../examples/aws-bedrock-agentcore/gateway-adapter.mjs).
Knolo does not call Bedrock, does not open a port, and does not read AWS IAM
credentials. The AgentCore host owns model invocation and AWS authentication.

```json
{
  "targetName": "knolo-knowledge",
  "transport": "stdio",
  "mcpServer": {
    "command": "npx",
    "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
  },
  "allowedTools": ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"]
}
```

`@knolo/mcp@0.2.7` is the pinned npm release. Image hashes, state roots, policy
paths, and the audit directory remain in `knolo-mcp.json`. Tool arguments
cannot change the caller, image, or policy. A missing or relative `--config`
path fails closed. A hash, state-root, or policy-root mismatch exits with
`IMAGE_INVALID` before the MCP session starts.

## Tools and receipts

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before returning
hits. Each hit carries `objectId` and the image `stateRoot`. Call `knolo_get`
with that `imageId`, `objectId`, and `stateRoot` to retrieve the authorized
passage.

A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. A
policy denial returns `ACCESS_DENIED`. An unwritable `auditDir` returns
`AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/aws-bedrock-agentcore/smoke.mjs
```

The smoke test validates `mcp-target.json`, runs adversarial tests against
`gateway-adapter.mjs`, drives a local stdio MCP session against the pinned
`examples/glama` Knowledge Image, wraps live `knolo_search` and `knolo_get`
outputs in Bedrock `toolResult` envelopes, and proves fail-closed rejection on
missing config, relative config, tampered `sha256`, tampered `stateRoot`,
tampered image bytes, and unwritable `auditDir`. No AWS account or network
access is required.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
