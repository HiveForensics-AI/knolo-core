# langgraph

A [LangGraph](https://langchain-ai.github.io/langgraphjs/) `StateGraph` that
uses `@knolo/langchain` (`KnoLoRetriever`) and `@knolo/tools`
(`KnoloOpenClawService`) to verify a pinned Knolo V5 Knowledge Image, retrieve
matching documents, and record the `openclaw-knolo-query-v1` `receiptId` in
graph state.

The host owns the model. This example does not call a live LLM and does not
read any API key.

## How the graph works

1. **`verifyPin`**: calls `service.verify(caller, imageId)` to verify the image
   bytes against the pinned `sha256` and `stateRoot`. A pin mismatch fails
   closed (`IMAGE_INVALID`).
2. **`retrieveVerified`**: executes `service.search(...)` under the mounted
   policy to write the audit receipt and emit a `qr_...` `receiptId`, then
   loads LangChain `Document` objects through `KnoLoRetriever({ imagePath })`.
3. **`formatCitation`**: formats the retrieved excerpt with `imageId`,
   `stateRoot`, and `receiptId`. A receipt is an integrity check; it does not
   mean a claim is proven.

## Run the offline test

From the repository root, with `@knolo/core`, `@knolo/langchain`, and
`@knolo/tools` built:

```bash
npm ci --prefix examples/langgraph
npm test --prefix examples/langgraph
```

The test generates a temporary pinned V5 image via
[`examples/google_adk_python/prepare-fixture.mjs`](../google_adk_python/prepare-fixture.mjs)
unless `KNOLO_MCP_CONFIG` is already set, verifies the `qr_` audit receipt on
disk, and asserts that a tampered pin rejects fail-closed.

The integration page is
[docs/integrations/langgraph.md](../../docs/integrations/langgraph.md).

---

## License

Apache-2.0
