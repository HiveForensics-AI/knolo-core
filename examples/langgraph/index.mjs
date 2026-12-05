import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoLoRetriever } from '@knolo/langchain';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

// A LangGraph graph that treats Knolo as a verified retriever node.
//
// The search node runs the @knolo/langchain retriever against a pinned V5
// image and records the query receipt: the result root the adapter returns
// in every document's metadata (metadata.v5Query.resultRoot), together with
// the plan root and the state root the query ran against. The verify node
// compares that state root with the pin the graph was built with and fails
// closed when they differ, so an answer is only produced for the exact
// image the host pinned.

export const KnoloState = Annotation.Root({
  query: Annotation(),
  documents: Annotation(),
  stateRoot: Annotation(),
  planRoot: Annotation(),
  receiptId: Annotation(),
  verified: Annotation(),
});

export function buildKnoloGraph({ retriever, pin }) {
  if (!retriever) throw new Error('buildKnoloGraph requires a retriever.');
  if (typeof pin !== 'string' || !pin.startsWith('sha256-')) {
    throw new Error('buildKnoloGraph requires a sha256- state root pin.');
  }

  async function searchNode(state) {
    const documents = await retriever.getRelevantDocuments(state.query);
    const v5Query = documents[0]?.metadata?.v5Query;
    if (!v5Query) {
      return { documents, stateRoot: null, planRoot: null, receiptId: null };
    }
    return {
      documents,
      stateRoot: v5Query.stateRoot,
      planRoot: v5Query.planRoot,
      receiptId: v5Query.resultRoot,
    };
  }

  async function verifyNode(state) {
    if (!state.documents || state.documents.length === 0) {
      throw new Error('knolo search returned no documents; nothing to cite.');
    }
    if (state.stateRoot !== pin) {
      throw new Error(
        `knolo state root ${state.stateRoot} does not match the pin ${pin}.`
      );
    }
    if (typeof state.receiptId !== 'string' || !state.receiptId) {
      throw new Error('knolo search recorded no receipt id.');
    }
    return { verified: true };
  }

  return new StateGraph(KnoloState)
    .addNode('search', searchNode)
    .addNode('verify', verifyNode)
    .addEdge(START, 'search')
    .addEdge('search', 'verify')
    .addEdge('verify', END)
    .compile();
}

export function createDemoImage() {
  const encoder = new TextEncoder();
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: { namespace: 'support' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Monthly plans are available within 14 days.'),
        meta: { namespace: 'support' },
      },
    ],
  });
}

const isMain =
  process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMain) {
  const image = createDemoImage();
  const pin = image.stateRoot;
  const retriever = new KnoLoRetriever({ image, topK: 2 });
  const graph = buildKnoloGraph({ retriever, pin });
  const result = await graph.invoke({ query: 'enterprise refunds' });
  console.log(`pin: ${pin}`);
  for (const doc of result.documents) {
    console.log('-', doc.pageContent, doc.metadata.id);
  }
  console.log(`receiptId: ${result.receiptId}`);
  console.log(`verified: ${result.verified}`);
}
