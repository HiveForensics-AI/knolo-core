# LangGraph Verified Retriever Example

This example builds a LangGraph-compatible retrieval workflow on top of
[`@knolo/langchain`](../../packages/langchain/README.md) (`@knolo/langchain@6.2.1`),
[`@knolo/core`](../../packages/core/README.md) (`@knolo/core@6.2.8`), and
[`@knolo/tools`](../../packages/knolo-tools/README.md) (`@knolo/tools@0.2.5`).
It mounts a pinned V5 Knowledge Image, retrieves LangChain `Document` objects
through `KnoLoRetriever`, writes and replays a query receipt (`qr_...`), and
routes answers only after receipt verification succeeds.

It runs 100% offline with no network access and no live LLM API keys.

A receipt is an integrity check; it does not mean a claim is proven.
Verification checks the pinned image bytes, state root, policy root, and
replayed query result. The host application owns the model.

## Graph topology

```text
START
  |
  v
retrieve        -- verifies pinned V5 image (SHA-256 + stateRoot), queries via
  |                @knolo/langchain KnoLoRetriever, writes @knolo/tools receipt
  v
verifyReceipt   -- replays query & verifies receipt digest, pin, and policy
  |
  v
grade           -- deterministic offline evidence check (replaceable by host LLM)
  |
  +--(supported)----> answer  --> END (grounded text + citations + receiptId)
  |
  +--(insufficient)-> abstain --> END (refuses to guess + verified receiptId)
```

## Prerequisites (from the repository root)

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
```

## Run the offline demo

```bash
node examples/langgraph-verified-retriever/index.mjs
```

For machine-readable JSON output:

```bash
node examples/langgraph-verified-retriever/index.mjs --json
```

## Run the offline smoke test suite

```bash
node --test examples/langgraph-verified-retriever/smoke.mjs
```

The smoke suite verifies:
- Pinned V5 retrieval through `@knolo/langchain` (`KnoLoRetriever`) returning
  `compatibility: "knowledge-image-v5"` and `v5Query.{stateRoot, planRoot, resultRoot}`.
- Replayable query receipt creation (`qr_...`) and verification before routing.
- Conditional routing (`answer` vs `abstain`) and deterministic outputs.
- Fail-closed rejection when the pinned V5 image bytes are tampered (`PIN_SHA256_MISMATCH`).
- Fail-closed rejection when the pinned `stateRoot` does not match (`PIN_STATE_ROOT_MISMATCH`).
- Fail-closed rejection when a recorded receipt file is tampered before `verifyReceipt`.
- Fail-closed rejection when `auditDir` is unwritable (`AUDIT_UNAVAILABLE`).
- Input validation rejecting `-0`, non-positive `topK`, and revoked Proxy objects.

## Drop-in wiring with `@langchain/langgraph`

Every node exported by `createKnoloLangGraphNodes(config)` uses LangGraph's
`(state) => partialStateUpdate` contract, so you can register the exact same
nodes on `@langchain/langgraph`'s `StateGraph` without modifying the retriever
logic:

```js
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { createKnoloLangGraphNodes } from './graph.mjs';

const GraphState = Annotation.Root({
  question: Annotation(),
  documents: Annotation({ default: () => [] }),
  receiptId: Annotation({ default: () => null }),
  receiptVerified: Annotation({ default: () => false }),
  receiptMeta: Annotation({ default: () => null }),
  v5QueryRoots: Annotation({ default: () => null }),
  grade: Annotation({ default: () => null }),
  answer: Annotation({ default: () => null }),
  disclaimer: Annotation({ default: () => '' }),
  steps: Annotation({
    reducer: (left, right) => left.concat(right),
    default: () => [],
  }),
});

const { nodes, routeAfterGrade } = await createKnoloLangGraphNodes({
  mountId: 'glama-demo',
  imagePath: '/absolute/path/to/demo.v5',
  sha256: '<64-char-hex-sha256>',
  stateRoot: 'sha256-<64-char-hex-state-root>',
  policyPath: '/absolute/path/to/policy.json',
  auditDir: '/absolute/path/to/audit',
  agentId: 'langgraph-agent',
  principal: 'mcp:reader',
  topK: 4,
});

const app = new StateGraph(GraphState)
  .addNode('retrieve', nodes.retrieve)
  .addNode('verifyReceipt', nodes.verifyReceipt)
  .addNode('grade', nodes.grade)
  .addNode('answer', nodes.answer)
  .addNode('abstain', nodes.abstain)
  .addEdge(START, 'retrieve')
  .addEdge('retrieve', 'verifyReceipt')
  .addEdge('verifyReceipt', 'grade')
  .addConditionalEdges('grade', routeAfterGrade, {
    answer: 'answer',
    abstain: 'abstain',
  })
  .addEdge('answer', END)
  .addEdge('abstain', END)
  .compile();
```

If your LangGraph host connects to Knolo over MCP stdio instead of importing
`@knolo/langchain` in-process, launch the pinned MCP server:

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/path/to/knolo-mcp.json
```

See also the integration guide at
[`docs/integrations/langgraph.md`](../../docs/integrations/langgraph.md).

## License

Apache-2.0
