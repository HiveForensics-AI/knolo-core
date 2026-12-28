# LangGraph

A LangGraph-style state graph over [`@knolo/langchain`](../../packages/langchain)'s
`KnoLoRetriever`. The graph is the classic corrective-retrieval shape: retrieve,
grade the documents, then answer with citations or give up. It runs with zero
framework dependencies, and the same node functions plug straight into
`@langchain/langgraph`.

```bash
npm install
npm run start
```

## The graph

```text
START -> retrieve -> grade -> (yes) -> generate -> END
                    \       \ (no)  -> giveUp   -> END
```

- `retrieve` calls `KnoLoRetriever.getRelevantDocuments(question)` and returns
  LangChain-style documents with `pageContent` and `metadata`.
- `grade` decides whether the retrieved documents are relevant. This demo uses
  a deterministic word-overlap check so it runs offline; a host application
  replaces this node with an LLM call. The model stays with the host.
- `generate` answers from the documents and cites the retrieved block ids.
- `giveUp` answers that nothing relevant was retrieved instead of guessing.

Knolo never calls a model. Retrieval is local-first and deterministic, and a
receipt recorded by the Knolo side stays on the machine that ran the query.
A receipt is an integrity check. It does not mean a claim is proven.

## Wiring it with @langchain/langgraph

The node functions in [`graph.mjs`](graph.mjs) receive a state object and
return a patch, which is what `StateGraph` passes to `addNode`. With the real
package the same graph is:

```js
import { END, START, StateGraph } from '@langchain/langgraph';
import { Annotation } from '@langchain/langgraph';
import { KnoLoRetriever } from '@knolo/langchain';

const GraphState = Annotation.Root({
  question: Annotation<string>,
  documents: Annotation({ reducer: (_, b) => b, default: () => [] }),
  grade: Annotation({ reducer: (_, b) => b, default: () => null }),
  answer: Annotation({ reducer: (_, b) => b, default: () => null }),
  steps: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] }),
});

const retriever = new KnoLoRetriever({ pack, topK: 2 });

const graph = new StateGraph(GraphState)
  .addNode('retrieve', async (state) => ({
    documents: await retriever.getRelevantDocuments(state.question),
    steps: ['retrieve'],
  }))
  .addNode('grade', (state) => {
    const relevant = gradeWithYourModel(state.question, state.documents);
    return { grade: relevant ? 'yes' : 'no', steps: ['grade'] };
  })
  .addNode('generate', (state) => ({
    answer: await answerWithYourModel(state.question, state.documents),
    steps: ['generate'],
  }))
  .addNode('giveUp', () => ({
    answer: { text: 'No relevant documents were retrieved.', citations: [] },
    steps: ['giveUp'],
  }))
  .addEdge(START, 'retrieve')
  .addEdge('retrieve', 'grade')
  .addConditionalEdges('grade', (state) =>
    state.grade === 'yes' ? 'generate' : 'giveUp'
  )
  .addEdge('generate', END)
  .addEdge('giveUp', END)
  .compile();

const result = await graph.invoke({ question: 'What adapter does KnoLo expose?' });
```

`gradeWithYourModel` and `answerWithYourModel` are host-owned; the demo's
deterministic versions live in [`graph.mjs`](graph.mjs).

## Smoke test

From the repository root, after building `@knolo/core`:

```bash
npm run build --workspace @knolo/core
node examples/langgraph/smoke.mjs
```

The smoke test builds a small pack, runs the graph for a relevant and an
unmatched question, checks the conditional edge, the citations and determinism.

---

## License

Apache-2.0
