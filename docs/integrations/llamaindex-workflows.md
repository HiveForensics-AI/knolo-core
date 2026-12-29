# LlamaIndex Workflows

LlamaIndex Workflows can use Knolo either over stdio with `@knolo/mcp@0.2.7` or
in-process via [`@knolo/llamaindex`](../../packages/llamaindex/README.md)
(`@knolo/llamaindex@6.2.1`), [`@knolo/tools`](../../packages/knolo-tools/README.md)
(`@knolo/tools@0.2.5`), and [`@knolo/core`](../../packages/core/README.md)
(`@knolo/core@6.2.8`). Knolo does not call a model and does not read an API key.
Workflow orchestration and LLM synthesis belong to the host.

## MCP stdio command

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Pins, access policy, and the audit
directory stay in `knolo-mcp.json`. Tool arguments cannot override the host
caller identity.

## Event-driven workflow pattern

1. `StartEvent` triggers a retrieval step that verifies the pinned V5 Knowledge
   Image (`sha256` + `stateRoot` + policy root) fail-closed.
2. `RetrieveEvent` carries the retrieved `@knolo/llamaindex` V5 nodes alongside
   the recorded `openclaw-knolo-query-v1` `receiptId` (`qr_...`).
3. `ReceiptVerifiedEvent` confirms `verifyReceipt(receiptId)` succeeded before
   any downstream grading, synthesis, or abstention step emits `StopEvent`.

A receipt is an integrity check; it does not mean a claim is proven.
A missing or relative `--config`, tampered image bytes, pin mismatch, tampered
receipt, or unwritable audit directory fails closed and returns no verified
answer.

## Example and offline smoke test

The example lives in
[`examples/llamaindex-workflows`](../../examples/llamaindex-workflows/README.md).
To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node --test examples/llamaindex-workflows/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
