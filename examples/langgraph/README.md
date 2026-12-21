# langgraph

A [LangGraph](https://github.com/langchain-ai/langgraphjs) `StateGraph` example built on top of [`@knolo/langchain`](../../packages/langchain/README.md) and [`@knolo/tools`](../../packages/knolo-tools/README.md) that treats Knolo as a **pinned, verified retriever node**.

The graph runs 100% locally with no hosted vector database, no proxy server, and no external LLM API key required for the offline smoke test.

## Graph Flow

```text
START
  └─► verify_pin  (checks V5 image byte SHA-256, structural integrity, and stateRoot)
        ├─ pin mismatch ──────────────────────────────► refuse_unverified ─► END
        └─ pin verified ─► retrieve_verified
                             (KnoLoRetriever on pinned V5 image +
                              KnoloOpenClawService audit receipt qr_* +
                              citeReceiptBundle -> knolo-verified-answer-v1)
                             ├─ authorized hits > 0 ──► compose_answer ────► END
                             └─ zero hits / denied ───► refuse_unverified ─► END
```

> Verification checks the image pin, query authorization, and portable receipt bundle integrity (`record-and-replay`). It does not decide that a claim inside the Knowledge Image is true in the real world.

## Run the Offline Smoke Test

From the repository root, with `@knolo/core` and `@knolo/tools` already built (Node.js 20+):

```bash
npm run build --workspace @knolo/core --workspace @knolo/tools
npm install --prefix examples/langgraph
npm run smoke --prefix examples/langgraph
```

Run the interactive demo script:

```bash
npm start --prefix examples/langgraph
```

## Wiring Your Own Chat Model

Pass an optional `synthesizer(state)` callback to `createKnoloLangGraph(...)` in [`graph.mjs`](./graph.mjs) to hand the verified `state.documents`, `state.receiptId`, and `state.verifiedAnswer` (`knolo-verified-answer-v1`) to any LangChain chat model node.

## What the Offline Smoke Test Verifies

1. **Happy path**: Verifies the V5 image pin, retrieves LangChain `Document` objects via `KnoLoRetriever`, records an `openclaw-knolo-query-v1` receipt (`qr_*`), verifies the portable `knolo-receipt-bundle-v1` independently with `verifyKnoloReceiptBundleV1`, and emits a `knolo-verified-answer-v1` citation.
2. **Tampered byte pin**: Fails closed at `verify_pin` (`PIN_SHA256_MISMATCH`) without querying or emitting a receipt.
3. **Tampered state root**: Fails closed at `verify_pin` (`PIN_STATE_ROOT_MISMATCH`).
4. **No matching hits**: Routes to `refuse_unverified` (`NO_VERIFIED_HITS`) while still recording the audit receipt for the empty search.
5. **Determinism**: Repeated graph runs return identical `stateRoot` and document payloads with distinct per-call audit receipt ids.

---

## License

Apache-2.0
