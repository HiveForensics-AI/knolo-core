import { readFile } from 'node:fs/promises';
import { END, START, StateGraph, Annotation } from '@langchain/langgraph';
import { KnoLoRetriever } from '@knolo/langchain';
import { KnoloOpenClawService } from '@knolo/tools';

export const KnoloGraphState = Annotation.Root({
  query: Annotation(),
  imageId: Annotation(),
  documents: Annotation({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  stateRoot: Annotation({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  receiptIds: Annotation({
    reducer: (left, right) => [...left, ...right],
    default: () => [],
  }),
  verified: Annotation({
    reducer: (_left, right) => right,
    default: () => false,
  }),
  answer: Annotation({
    reducer: (_left, right) => right,
    default: () => '',
  }),
});

export async function loadKnoloConfig(configPath) {
  const raw = JSON.parse(await readFile(configPath, 'utf8'));
  return {
    agentId: raw.agentId ?? raw.mounts?.[0]?.agents?.[0] ?? 'mcp',
    mounts: raw.mounts ?? [],
    auditDir: raw.auditDir,
    maxImageBytes: raw.maxImageBytes,
    maxHits: raw.maxHits,
    maxExcerptBytes: raw.maxExcerptBytes,
    maxQueryBytes: raw.maxQueryBytes,
  };
}

export function buildVerifiedRetrieverGraph(config, { topK = 4 } = {}) {
  const caller = { agentId: config.agentId };
  const service = new KnoloOpenClawService({
    mounts: config.mounts,
    auditDir: config.auditDir,
    maxImageBytes: config.maxImageBytes,
    maxHits: config.maxHits,
    maxExcerptBytes: config.maxExcerptBytes,
    maxQueryBytes: config.maxQueryBytes,
  });

  const mountById = new Map(config.mounts.map((mount) => [mount.id, mount]));

  const verifyPinNode = async (state) => {
    const verification = await service.verify(caller, state.imageId);
    const entry = verification.results.find(
      (item) => item.id === state.imageId
    );
    if (!entry || !entry.valid) {
      throw new Error(
        `IMAGE_INVALID: Pin verification failed for ${state.imageId}: ${entry?.error ?? 'missing mount'}`
      );
    }
    return {
      verified: true,
      stateRoot: entry.stateRoot,
    };
  };

  const retrieveVerifiedNode = async (state) => {
    const mount = mountById.get(state.imageId);
    if (!mount) {
      throw new Error(`IMAGE_UNAVAILABLE: Unknown mount ${state.imageId}`);
    }

    // Policy-enforced search writes the openclaw-knolo-query-v1 audit receipt.
    const search = await service.search(caller, {
      query: state.query,
      imageIds: [state.imageId],
      limit: topK,
    });

    // @knolo/langchain KnoLoRetriever provides LangChain Document objects over the verified V5 image.
    const retriever = new KnoLoRetriever({
      imagePath: mount.path,
      topK,
    });
    const docs = await retriever.getRelevantDocuments(state.query);
    const receiptIds = search.receipts.map((receipt) => receipt.receiptId);

    return {
      documents: docs.map((doc, index) => ({
        pageContent: doc.pageContent,
        metadata: {
          ...doc.metadata,
          receiptId: search.hits[index]?.receiptId ?? receiptIds[0] ?? null,
        },
      })),
      receiptIds,
    };
  };

  const formatCitationNode = async (state) => {
    const topDoc = state.documents[0];
    const receiptId = state.receiptIds[0] ?? 'none';
    const excerpt = topDoc
      ? topDoc.pageContent.trim()
      : 'No matching evidence.';
    return {
      answer: `${excerpt}\n\n[imageId=${state.imageId} stateRoot=${state.stateRoot} receiptId=${receiptId}]`,
    };
  };

  const graph = new StateGraph(KnoloGraphState)
    .addNode('verifyPin', verifyPinNode)
    .addNode('retrieveVerified', retrieveVerifiedNode)
    .addNode('formatCitation', formatCitationNode)
    .addEdge(START, 'verifyPin')
    .addEdge('verifyPin', 'retrieveVerified')
    .addEdge('retrieveVerified', 'formatCitation')
    .addEdge('formatCitation', END);

  return graph.compile();
}
