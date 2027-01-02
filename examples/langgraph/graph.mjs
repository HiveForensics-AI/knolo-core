// A LangGraph-style state graph over KnoLoRetriever.
//
// This module is deliberately dependency-free so the example runs offline in
// CI. The state shape, the node functions and the conditional edge match what
// `@langchain/langgraph`'s `StateGraph` calls, so the same nodes can be moved
// to the real package without changes; README.md shows that wiring.
//
// The graph is the classic corrective-retrieval shape:
//
//   START -> retrieve -> grade -> (yes) -> generate -> END
//                     \        \ (no)  -> giveUp   -> END
//
// The model stays with the host. `retrieve` is the only Knolo-aware node and
// it never calls a model; `grade` uses a deterministic word-overlap check in
// this demo and is the node a host would replace with an LLM call.

const DEFAULT_STOPWORDS = new Set([
  'what',
  'which',
  'does',
  'the',
  'for',
  'with',
  'from',
  'this',
  'that',
  'have',
  'into',
  'your',
  'about',
  'when',
  'where',
  'will',
]);

function words(text, options) {
  const matches =
    String(text)
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? [];
  return matches.filter(
    (word) =>
      word.length >= options.minWordLength && !options.stopwords.has(word)
  );
}

export function createRetrievalGraph(retriever, options = {}) {
  const config = {
    minWordLength: options.minWordLength ?? 4,
    stopwords: new Set([...DEFAULT_STOPWORDS, ...(options.stopwords ?? [])]),
  };

  // LangGraph nodes receive the state and return a patch to merge into it.
  async function retrieve(state) {
    const documents = await retriever.getRelevantDocuments(state.question);
    return { documents, steps: [...state.steps, 'retrieve'] };
  }

  function gradeDocuments(state) {
    const questionWords = new Set(words(state.question, config));
    const relevant = state.documents.some((doc) =>
      words(doc.pageContent, config).some((word) => questionWords.has(word))
    );
    return {
      grade: relevant ? 'yes' : 'no',
      steps: [...state.steps, 'grade'],
    };
  }

  function generate(state) {
    return {
      answer: {
        text: state.documents.map((doc) => doc.pageContent).join(' '),
        citations: state.documents.map((doc) => doc.metadata.id),
      },
      steps: [...state.steps, 'generate'],
    };
  }

  function giveUp(state) {
    return {
      answer: {
        text: 'No relevant documents were retrieved for this question.',
        citations: [],
      },
      steps: [...state.steps, 'giveUp'],
    };
  }

  const nodes = { retrieve, gradeDocuments, generate, giveUp };
  // Mirrors StateGraph.addEdge and addConditionalEdges.
  const edges = { START: 'retrieve', retrieve: 'gradeDocuments' };
  const conditionalEdges = {
    gradeDocuments: (state) => (state.grade === 'yes' ? 'generate' : 'giveUp'),
  };

  async function invoke(input) {
    let state = {
      question: input.question,
      documents: [],
      grade: null,
      answer: null,
      steps: [],
    };
    let name = edges.START;
    while (name !== 'END') {
      const node = nodes[name];
      if (!node) throw new Error(`Unknown graph node: ${name}.`);
      const patch = await node(state);
      state = { ...state, ...patch };
      name = conditionalEdges[name]
        ? conditionalEdges[name](state)
        : (edges[name] ?? 'END');
    }
    return state;
  }

  return { invoke, nodes, edges, conditionalEdges };
}
