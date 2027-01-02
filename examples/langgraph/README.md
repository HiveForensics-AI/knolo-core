# langgraph

A LangGraph-style graph that treats Knolo as a verified retriever node. It
searches a pinned Knowledge Image through `KnoLoRetriever` from
`@knolo/langchain`, records the receipt id of that retrieval, and replays it
before answering. This is not the basic LangChain retriever example; see
[langchain-basic](../langchain-basic/README.md) for the plain retriever wrapper.

## Graph

```
START -> retrieve -> (receiptId ? verify : abstain) -> answer -> END
```

- `retrieve` checks the image pin (`sha256` and state root in `pins.json`),
  fails closed on a mismatch, then runs `KnoLoRetriever` over the mounted image.
  The receipt id is the V5 query result root recorded in the hit metadata.
- `verify` re-checks the pin, replays the same V5 query and re-verifies the
  query result with `@knolo/core` before accepting the recorded receipt id.
- `answer` returns the top grounded hit with citations and the receipt id, or
  `abstain` when the pin has no grounded evidence.

`graph.mjs` uses a dependency-free `StateGraph` with the
`@langchain/langgraph` surface (`addNode`, `addEdge`, `addConditionalEdges`,
`compile`, `invoke`), so no `@langchain/*` install is required. The nodes take
plain JSON state and can be lifted into a real `@langchain/langgraph` graph as
is.

## Pinned image

`image.v5` holds the fixture chunks and `pins.json` holds its `sha256` plus
state root. Regenerate both with:

```bash
node prepare.mjs
```

## Run

```bash
npm install
npm run start
```

## Offline test

```bash
node --test graph.test.mjs
```

The test needs no network and no model. It checks the committed pin, the
recorded receipt id against a direct `@knolo/core` query, abstention when no
chunk matches, and that an unpinned image fails closed before retrieval.

---

## License

Apache-2.0
