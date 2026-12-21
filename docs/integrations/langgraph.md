# LangGraph

LangGraph applications in Node.js can treat Knolo as a verified retriever node
on top of [`@knolo/langchain`](../../packages/langchain/README.md) and
[`@knolo/tools`](../../packages/knolo-tools/README.md). Knolo does not call a
model and does not read an API key.

## Pattern

The example graph in [`examples/langgraph`](../../examples/langgraph/README.md)
wires three deterministic nodes into a `@langchain/langgraph` `StateGraph`:

1. **`verifyPin`**: checks the mounted image against its pinned `sha256` and
   `stateRoot` via `KnoloOpenClawService.verify`. Any pin mismatch aborts the
   graph before retrieval.
2. **`retrieveVerified`**: calls `KnoloOpenClawService.search` to enforce the
   deny-default policy and write an `openclaw-knolo-query-v1` receipt (`qr_...`)
   to `auditDir`, then fetches `Document` chunks with `KnoLoRetriever`.
3. **`formatCitation`**: records `imageId`, `stateRoot`, and `receiptId` in
   graph state alongside the retrieved excerpts.

Verification checks the image pin and policy. It does not decide that a claim
is true. A receipt is an integrity check; it does not mean a claim is proven.

## Run the offline test

From the repository root:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm ci --prefix examples/langgraph
npm test --prefix examples/langgraph
```

The test runs offline without calling a model.
