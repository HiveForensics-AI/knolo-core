# LlamaIndex Workflows Integration

This example integrates Knolo into an event-driven LlamaIndex Workflows runtime
with two verified paths:

1. **MCP stdio (`@knolo/mcp@0.2.7`)** via `mcp-config.json` for Python or
   TypeScript LlamaIndex Workflows using MCP tool specs.
2. **In-process typed event workflow (`workflow.mjs`)** using
   [`@knolo/llamaindex`](../../packages/llamaindex/README.md)
   (`@knolo/llamaindex@6.2.1`), [`@knolo/tools`](../../packages/knolo-tools/README.md)
   (`@knolo/tools@0.2.5`), and [`@knolo/core`](../../packages/core/README.md)
   (`@knolo/core@6.2.8`) over a pinned V5 Knowledge Image.

Unlike `examples/llamaindex-basic` (a minimal V4 retriever snippet), this
example models typed workflow events (`StartEvent -> RetrieveEvent ->
ReceiptVerifiedEvent -> StopEvent`), verifies byte SHA-256 and `stateRoot` pins
before querying, records and replays an `openclaw-knolo-query-v1` query receipt
(`qr_...`), and tests both MCP stdio and workflow fail-closed paths offline.

A receipt is an integrity check; it does not mean a claim is proven.
Knolo does not call a model and does not read a model API key. The host
application owns the model.

## Prerequisites (from the repository root)

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
```

## Run the offline smoke test

```bash
node --test examples/llamaindex-workflows/smoke.mjs
```

## LlamaIndex Workflows wiring (stdio MCP)

Launch Knolo over stdio using the pinned npm release:

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/path/to/knolo-mcp.json
```

In a Python `llama-index-workflows` project with `llama-index-tools-mcp`, pass
the same command to `BasicMCPClient` and bind the returned tools (`knolo_search`,
`knolo_get`, `knolo_verify`, `knolo_status`) inside a `@step` handler that emits
a typed event carrying the `receiptId` and `stateRoot`.

In a TypeScript/JavaScript `@llamaindex/workflow` project, wire the steps
exported by `createKnoloWorkflow(config)` (`retrieveStep`, `verifyReceiptStep`,
`finalizeStep`) directly onto your `Workflow` event handlers.

See also [`docs/integrations/llamaindex-workflows.md`](../../docs/integrations/llamaindex-workflows.md).

## License

Apache-2.0
