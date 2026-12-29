// Minimal LangGraph-compatible StateGraph runner that wires a verified Knolo
// retriever node on top of @knolo/langchain and @knolo/tools.
//
// The graph runs three explicit nodes:
//   1. verify_pin   -> verifies the pinned Knowledge Image bytes & stateRoot
//   2. retrieve     -> queries the pinned image through @knolo/langchain and
//                      records a deterministic qr_ receipt via @knolo/tools
//   3. answer       -> verifies the written receipt and returns grounded
//                      excerpts with receiptId, stateRoot, and objectIds
import { KnoLoRetriever } from '@knolo/langchain';
import { KnoloOpenClawService } from '@knolo/tools';

/**
 * Run a sequential LangGraph-style state graph with a verified Knolo retriever
 * node. Any StateGraph implementation (such as `@langchain/langgraph`) can
 * register these exact node functions (`verifyPinNode`, `retrieveNode`,
 * `verifyAndSynthesizeNode`) with the same state contract.
 */
export function createKnoloLangGraphNodes({
  mount,
  auditDir,
  agentId = 'langgraph-agent',
  topK = 3,
}) {
  const caller = { agentId };
  let servicePromise = null;
  const getService = () => {
    if (!servicePromise) {
      servicePromise = KnoloOpenClawService.create({
        auditDir,
        mounts: [mount],
      });
    }
    return servicePromise;
  };

  const retriever = new KnoLoRetriever({
    imagePath: mount.path,
    topK,
  });

  async function verifyPinNode(state) {
    const service = await getService();
    const [verification] = await service.verify(mount.id, caller);
    return {
      ...state,
      pinVerified: verification.valid === true,
      verifiedStateRoot: verification.stateRoot,
      verifiedByteSha256: verification.byteSha256,
    };
  }

  async function retrieveNode(state) {
    const service = await getService();
    const [docs, searchResult] = await Promise.all([
      retriever.getRelevantDocuments(state.question),
      service.search(
        { query: state.question, imageIds: [mount.id], limit: topK },
        caller
      ),
    ]);
    const receipt = searchResult.receipts[0] ?? null;
    if (!receipt) {
      throw new Error('Knolo verified retriever node did not emit a receipt.');
    }
    return {
      ...state,
      documents: docs.map((doc) => ({
        pageContent: doc.pageContent,
        objectId: doc.metadata.id,
        stateRoot: doc.metadata.v5Query?.stateRoot ?? null,
      })),
      hits: searchResult.hits,
      receiptId: receipt.receiptId,
      receipt,
    };
  }

  async function verifyAndSynthesizeNode(state) {
    const service = await getService();
    await service.verifyReceipt(state.receiptId);
    const citations = state.hits.map((hit) => ({
      imageId: hit.imageId,
      objectId: hit.objectId,
      stateRoot: hit.stateRoot,
      receiptId: hit.receiptId,
    }));
    const summary =
      state.documents.length > 0
        ? state.documents.map((doc) => doc.pageContent.trim()).join('\n\n')
        : 'No verified evidence matched the query.';
    return {
      ...state,
      receiptVerified: true,
      citations,
      answer: summary,
    };
  }

  return {
    verifyPinNode,
    retrieveNode,
    verifyAndSynthesizeNode,
  };
}

export async function runKnoloLangGraph(initialState, options) {
  const { verifyPinNode, retrieveNode, verifyAndSynthesizeNode } =
    createKnoloLangGraphNodes(options);
  let state = { ...initialState };
  state = await verifyPinNode(state);
  state = await retrieveNode(state);
  state = await verifyAndSynthesizeNode(state);
  return state;
}
