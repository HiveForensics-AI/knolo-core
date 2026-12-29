# LangGraph

Use [`@knolo/langchain`](../../packages/langchain/README.md) (`@knolo/langchain@6.2.1`)
with [`@knolo/tools`](../../packages/knolo-tools/README.md) (`@knolo/tools@0.2.5`)
and [`@knolo/core`](../../packages/core/README.md) (`@knolo/core@6.2.8`) to run
Knolo as a verified retriever node inside a LangGraph `StateGraph`. Knolo does
not call a model and does not read a model API key; the host application owns
the model and optional LLM grading/generation nodes.

A host that prefers an out-of-process MCP stdio server can launch the pinned
published package instead:

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

## Pattern

1. Pin a local V5 Knowledge Image by file SHA-256 and `stateRoot`, paired with
   an explicit access policy and audit directory.
2. In the `retrieve` node, verify the pinned image fail-closed, query through
   `KnoLoRetriever` from `@knolo/langchain`, and write an
   `openclaw-knolo-query-v1` query receipt (`qr_...`) via
   `KnoloOpenClawService` from `@knolo/tools`.
3. In the `verifyReceipt` node, replay and verify the recorded receipt id
   before downstream grading, answer generation, or abstention.
4. Keep the `receiptId`, `stateRoot`, `planRoot`, `resultRoot`, and cited
   `objectId` values in graph state alongside the final output.

A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the image bytes, state root, policy root, and replayed
query result. A pin mismatch, policy denial, tampered receipt, or unwritable
audit directory fails closed and returns no verified answer.

## Example and offline smoke test

The runnable example and offline test suite live in
[`examples/langgraph-verified-retriever`](../../examples/langgraph-verified-retriever/README.md).
From the repository root:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/langgraph-verified-retriever/index.mjs
node --test examples/langgraph-verified-retriever/smoke.mjs
```

Server configuration for stdio MCP hosts is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). The LangChain adapter
package is documented in [`@knolo/langchain`](../../packages/langchain/README.md).
