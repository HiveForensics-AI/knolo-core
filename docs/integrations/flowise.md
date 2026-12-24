# Flowise

Load the [Knolo chatflow](../../examples/flowise/chatflow.json) in Flowise 3.1.4. Its Tool Agent connects to Custom MCP, Buffer Memory and ChatOllama. Follow the [setup instructions](../../examples/flowise/README.md) to preinstall `@knolo/mcp@0.2.6`, allowlist its script, set the pinned image config path and choose an accessible tool-calling model. For an existing flow, use the [single server configuration](../../examples/flowise/mcp-server.json).

For a live model, follow the [Chrome and Ollama check](../../examples/flowise/README.md#browser-check-with-a-live-model) to compare the answer with its query receipt.

The [offline smoke](../../examples/flowise/smoke.mjs) checks wiring, tool discovery, search, audit receipts and failure cases without Flowise. The [Docker test](../../examples/flowise/e2e.sh) exercises the Flowise API and agent with a deterministic Ollama test endpoint. It requires no model weights or API keys. See the [MCP server README](../../packages/mcp/README.md) for pins, policy and audit configuration.
