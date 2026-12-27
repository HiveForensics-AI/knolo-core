# AutoGen

The [AutoGen Python reader](../../examples/autogen/README.md) addresses
[#304](https://github.com/HiveForensics-AI/knolo-core/issues/304). It connects an
`AssistantAgent` to the published `@knolo/mcp@0.2.6` server using a persistent
stdio `McpWorkbench`. It uses AutoGen 0.7.5 and MCP 1.30.0. AG2 support is not
claimed by this example.

The host supplies the model client. Knolo serves the four read-only tools:
`knolo_search`, `knolo_get`, `knolo_verify` and `knolo_status`. The server owns
pin validation, policy checks and standard receipts. Configuration stays in a
trusted local file; tool arguments cannot select the caller identity.

## Pinned evidence flow

1. Pin the image by SHA-256 and stateRoot, with a matching policy file.
2. Search the approved image. Hits carry imageId, objectId, stateRoot and a
   receiptId; the standard query receipt is written before results return.
3. Pass the hit's identity and stateRoot to `knolo_get` to read that evidence.
4. Use `knolo_verify` to check the selected image's bytes and roots.

Verification checks integrity and policy, not real-world truth. A stale root,
policy denial or unavailable audit directory is an error, not supporting evidence.
The reader example accepts exactly the four tools above; configs enabling KAR or
KITE need a separately adapted host integration.

## Run and validate

The example README contains complete commands for environment setup, building the
local server, generating synthetic fixtures and running the tests. Its smoke uses
a replay client to execute actual agent tool calls without a model API. It checks
identity association across config, status, search, get, verify and saved receipts,
and exercises invalid pins, denied access, missing objects and audit failures.

The replay validates tool execution and data flow. It does not measure model
reasoning. Receipt persistence checks do not replace the
[portable receipt verification workflow](../guides/receipt-bundle.md).

CI uses the local server with all dependencies installed before execution.
Published-server compatibility is checked separately using the example's default
pinned `npx` command, which may require registry access.

See [MCP server configuration](../../packages/mcp/README.md#config) for mount,
policy, identity and audit settings.
