import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { mountKnowledgeImageV5, verifyKnowledgeImageV5 } from '@knolo/core';
import { KnoLoRetriever } from '@knolo/langchain';
import { KnoloOpenClawService, citeReceiptBundle } from '@knolo/tools';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * LangGraph state for a fail-closed, receipt-audited Knolo retrieval flow.
 *
 * Verification checks the image pin, query authorization, and receipt bundle
 * integrity. It does not decide that a claim inside the pack is true.
 */
export const KnoloGraphState = Annotation.Root({
  query: Annotation(),
  caller: Annotation({
    reducer: (_, next) => next,
    default: () => ({ agentId: 'langgraph-agent', runId: 'offline-run' }),
  }),
  pinVerified: Annotation({
    reducer: (_, next) => next,
    default: () => false,
  }),
  byteSha256: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  stateRoot: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  documents: Annotation({
    reducer: (_, next) => next,
    default: () => [],
  }),
  receiptId: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  receiptBundle: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  verifiedAnswer: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  status: Annotation({
    reducer: (_, next) => next,
    default: () => 'pending',
  }),
  errorCode: Annotation({
    reducer: (_, next) => next,
    default: () => null,
  }),
  answer: Annotation({
    reducer: (_, next) => next,
    default: () => '',
  }),
});

/**
 * Create a compiled LangGraph StateGraph that treats Knolo as a pinned,
 * verified retriever node built on top of `@knolo/langchain` and `@knolo/tools`.
 *
 * Nodes:
 *   1. `verify_pin`         — Recomputes SHA-256 and stateRoot of the V5 image
 *                             and fails closed if either pin does not match.
 *   2. `retrieve_verified`  — Queries the pinned image via `KnoLoRetriever`
 *                             (`@knolo/langchain`) and records an
 *                             `openclaw-knolo-query-v1` audit receipt via
 *                             `KnoloOpenClawService` (`@knolo/tools`), then
 *                             verifies & cites the portable receipt bundle.
 *   3. `compose_answer`     — Emits a grounded answer citing `receiptId` and
 *                             `knolo-verified-answer-v1` (replace with your
 *                             chat model node for LLM synthesis).
 *   4. `refuse_unverified`  — Fails closed when pin verification fails, policy
 *                             denies access, or no verified hits match.
 */
export async function createKnoloLangGraph({
  imageId = 'pinned-pack',
  imagePath,
  expectedSha256,
  expectedStateRoot,
  policyPath,
  auditDir,
  principal = 'langgraph:reader',
  packReference,
  agents = ['langgraph-agent'],
  topK = 4,
  synthesizer,
}) {
  if (
    !imagePath ||
    !expectedSha256 ||
    !expectedStateRoot ||
    !policyPath ||
    !auditDir
  ) {
    throw new Error(
      'createKnoloLangGraph requires imagePath, expectedSha256, expectedStateRoot, policyPath, and auditDir.'
    );
  }

  let policyObject = null;
  let cachedService = null;

  async function verifyPinNode() {
    const bytes = new Uint8Array(await readFile(imagePath));
    const actualSha256 = sha256Hex(bytes);
    if (actualSha256 !== expectedSha256) {
      return {
        pinVerified: false,
        byteSha256: actualSha256,
        stateRoot: null,
        status: 'refused',
        errorCode: 'PIN_SHA256_MISMATCH',
      };
    }

    try {
      verifyKnowledgeImageV5(bytes);
    } catch {
      return {
        pinVerified: false,
        byteSha256: actualSha256,
        stateRoot: null,
        status: 'refused',
        errorCode: 'IMAGE_INTEGRITY_FAILED',
      };
    }

    const mounted = mountKnowledgeImageV5(bytes);
    if (mounted.stateRoot !== expectedStateRoot) {
      return {
        pinVerified: false,
        byteSha256: actualSha256,
        stateRoot: mounted.stateRoot,
        status: 'refused',
        errorCode: 'PIN_STATE_ROOT_MISMATCH',
      };
    }

    return {
      pinVerified: true,
      byteSha256: actualSha256,
      stateRoot: mounted.stateRoot,
      errorCode: null,
    };
  }

  async function retrieveVerifiedNode(state) {
    const bytes = new Uint8Array(await readFile(imagePath));
    const mounted = mountKnowledgeImageV5(bytes);

    if (!policyObject) {
      policyObject = JSON.parse(await readFile(policyPath, 'utf8'));
    }
    if (!cachedService) {
      cachedService = await KnoloOpenClawService.create({
        auditDir,
        mounts: [
          {
            id: imageId,
            path: imagePath,
            sha256: expectedSha256,
            stateRoot: expectedStateRoot,
            policyPath,
            agents,
            principal,
          },
        ],
      });
    }

    // 1. Retrieve LangChain Documents directly from the pinned V5 Knowledge Image.
    const retriever = new KnoLoRetriever({ image: mounted, topK });
    const documents = await retriever.getRelevantDocuments(state.query);

    // 2. Record a deterministic openclaw-knolo-query-v1 receipt via @knolo/tools.
    let auditSearch;
    try {
      auditSearch = await cachedService.search(
        { query: state.query, imageId, limit: topK },
        state.caller
      );
    } catch (error) {
      return {
        documents: [],
        receiptId: null,
        receiptBundle: null,
        verifiedAnswer: null,
        status: 'refused',
        errorCode: error?.code ?? 'AUDIT_FAILED',
      };
    }

    const receiptId =
      auditSearch.receipts?.[0]?.receiptId ??
      auditSearch.hits?.[0]?.receiptId ??
      null;
    if (!receiptId || !receiptId.startsWith('qr_')) {
      return {
        documents: [],
        receiptId: null,
        receiptBundle: null,
        verifiedAnswer: null,
        status: 'refused',
        errorCode: 'RECEIPT_MISSING',
      };
    }

    // Load the written audit record and package + verify a portable receipt bundle.
    const receiptPath = path.join(auditDir, `${receiptId}.json`);
    const receiptRecord = JSON.parse(await readFile(receiptPath, 'utf8'));
    const bundle = {
      version: 'knolo-receipt-bundle-v1',
      type: 'openclaw-knolo-query-v1',
      pack: {
        byteSha256: expectedSha256,
        stateRoot: expectedStateRoot,
        ...(packReference ? { reference: packReference } : {}),
      },
      principal,
      policy: policyObject,
      redacted: null,
      receipt: receiptRecord,
    };

    const rawBundleBytes = new TextEncoder().encode(JSON.stringify(bundle));
    const citation = citeReceiptBundle(bundle, bytes, rawBundleBytes);

    // Keep only documents allowed by the verified audit authorization decision.
    const allowedIds = new Set(
      (receiptRecord.authorization?.allowedHits ?? []).map((h) => h.objectId)
    );
    const authorizedDocs = documents.filter((doc) =>
      allowedIds.has(doc.metadata?.id)
    );

    if (authorizedDocs.length === 0) {
      return {
        documents: [],
        receiptId,
        receiptBundle: bundle,
        verifiedAnswer: citation.answer,
        status: 'refused',
        errorCode: 'NO_VERIFIED_HITS',
      };
    }

    return {
      documents: authorizedDocs.map((doc) => ({
        pageContent: doc.pageContent,
        metadata: {
          ...doc.metadata,
          receiptId,
          bundleSha256: citation.answer.bundleSha256,
        },
      })),
      receiptId,
      receiptBundle: bundle,
      verifiedAnswer: citation.answer,
      status: 'verified',
      errorCode: null,
    };
  }

  async function composeAnswerNode(state) {
    if (typeof synthesizer === 'function') {
      const answer = await synthesizer(state);
      return { answer, status: 'answered' };
    }
    const excerpts = state.documents
      .map((doc, idx) => `[${idx + 1}] (${doc.metadata.id}) ${doc.pageContent}`)
      .join('\n');
    const answer = [
      `Verified Knolo retrieval (${state.documents.length} hit(s), receipt ${state.receiptId}):`,
      excerpts,
      `Pin: stateRoot=${state.stateRoot} bundle=${state.verifiedAnswer.bundleSha256}`,
    ].join('\n');
    return { answer, status: 'answered' };
  }

  async function refuseUnverifiedNode(state) {
    const code = state.errorCode ?? 'UNVERIFIED';
    const receiptSuffix = state.receiptId
      ? ` (receipt ${state.receiptId})`
      : '';
    return {
      status: 'refused',
      answer: `Refused [${code}]: unable to produce a verified Knolo-grounded answer${receiptSuffix}.`,
    };
  }

  const graph = new StateGraph(KnoloGraphState)
    .addNode('verify_pin', verifyPinNode)
    .addNode('retrieve_verified', retrieveVerifiedNode)
    .addNode('compose_answer', composeAnswerNode)
    .addNode('refuse_unverified', refuseUnverifiedNode)
    .addEdge(START, 'verify_pin')
    .addConditionalEdges('verify_pin', (state) =>
      state.pinVerified ? 'retrieve_verified' : 'refuse_unverified'
    )
    .addConditionalEdges('retrieve_verified', (state) =>
      state.status === 'verified' && state.documents.length > 0
        ? 'compose_answer'
        : 'refuse_unverified'
    )
    .addEdge('compose_answer', END)
    .addEdge('refuse_unverified', END);

  return graph.compile();
}
