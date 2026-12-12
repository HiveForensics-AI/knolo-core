# langgraph

A [LangGraph](https://langchain-ai.github.io/langgraphjs/) graph that treats
Knolo as a verified retriever node, on top of
[`@knolo/langchain`](../../packages/langchain/README.md) 6.2.0. This is not
the basic retriever example: the graph adds a verify node between retrieval
and any answer, and it records the query receipt in its state.

The graph has two nodes:

- `search` runs `KnoLoRetriever` against a pinned V5 Knowledge Image and
  records the receipt of that query: the `resultRoot` the adapter returns in
  every document's metadata (`metadata.v5Query.resultRoot`), with the
  `planRoot` and the `stateRoot` the query ran against.
- `verify` compares that state root with the pin the graph was built with.
  A different image, or a search with no hits, throws and the graph ends
  without a verified result. Nothing downstream can cite an unverified hit.

The recorded receipt id is the V5 query result root. It names the exact
query run: the plan, the image state root, and the result set. The MCP
audit receipt (`qr_…`, written by `@knolo/mcp`) is a different artifact;
this example does not run the MCP server and does not call a model. A host
that wants both can run the same search through the MCP server and keep
the `qr_` receipt as well.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image pin. It does not decide that a claim is true.

## Run the demo

From this directory, with `@knolo/core` and `@knolo/langchain` already
built:

```bash
npm install
npm run start
```

The demo builds a two-chunk image in code, pins its state root, and runs
one search for `enterprise refunds`. It prints the hit, the recorded
receipt id, and `verified: true`.

## Run the offline test

```bash
npm test
```

The test invokes the compiled graph three times: once against the pinned
image (documents found, receipt id recorded, verified), once with a wrong
pin (the graph rejects), and once with a query that matches nothing (the
graph rejects). No network, no model, no API key.

Versions used here: `@langchain/langgraph` 0.4.10 and
`@langchain/core` 0.3.80.

---

## License

Apache-2.0
