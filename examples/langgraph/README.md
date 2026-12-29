# LangGraph verified retriever example

A LangGraph-style graph built on top of [`@knolo/langchain`](../../packages/langchain/README.md)
and [`@knolo/tools`](../../packages/knolo-tools/README.md) that treats Knolo as
a **verified retriever node** rather than an unverified vector store.

## Graph topology

```text
verify_pin  -->  retrieve (KnoLoRetriever + qr_ receipt)  -->  verify_and_synthesize
```

1. **`verifyPinNode`** checks the pinned Knowledge Image bytes (`sha256`) and
   `stateRoot` before any query executes.
2. **`retrieveNode`** queries the pinned V5 image via `KnoLoRetriever` and
   `KnoloOpenClawService.search(...)`, recording the `qr_` receipt id in graph
   state.
3. **`verifyAndSynthesizeNode`** calls `verifyReceipt(state.receiptId)` and
   emits grounded answer text plus citations (`imageId`, `objectId`,
   `stateRoot`, `receiptId`).

The node functions exported from [`graph.mjs`](graph.mjs) follow the standard
`(state) => Promise<partialState>` signature, so they drop directly into
`StateGraph` from `@langchain/langgraph` when connecting a host LLM.

## Offline test

From the repository root, after building `@knolo/core` and `@knolo/tools`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/langgraph/smoke.mjs
```

`smoke.mjs` runs completely offline against the pinned fixture image in
[`examples/glama`](../glama/README.md), asserts that a `qr_` receipt is
written and verified, and confirms that a tampered SHA-256 pin fails closed.

A receipt is an integrity check. It does not mean a claim is proven.

---

## License

Apache-2.0
