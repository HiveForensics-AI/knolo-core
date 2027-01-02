// LangGraph verified retriever example on top of @knolo/langchain (#311, References #294).
//
// Node functions follow @langchain/langgraph's StateGraph contract:
//   node(state) => partialStateUpdate
//
// Graph topology:
//   START -> retrieve -> verifyReceipt -> grade -> (supported)    -> answer  -> END
//                                               \-> (insufficient) -> abstain -> END
//
// Knolo stays model-free and offline. `retrieve` verifies the pinned V5
// Knowledge Image (byte SHA-256 + stateRoot + policy), retrieves LangChain
// Documents through @knolo/langchain's KnoLoRetriever, and records a
// replayable `openclaw-knolo-query-v1` receipt id (`qr_...`) via @knolo/tools.
// `verifyReceipt` replays and verifies that receipt before grading or answering.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { KnoLoRetriever } from '@knolo/langchain';
import { KnoloOpenClawService } from '@knolo/tools';

export const RECEIPT_INTEGRITY_DISCLAIMER =
  'A receipt is an integrity check; it does not mean a claim is proven.';

const HEX_64_RE = /^[a-f0-9]{64}$/;
const STATE_ROOT_RE = /^sha256-[a-f0-9]{64}$/;
const RECEIPT_ID_RE = /^qr_[a-f0-9]{24}$/;

const STOPWORDS = new Set([
  'about',
  'after',
  'are',
  'before',
  'can',
  'does',
  'for',
  'from',
  'have',
  'how',
  'into',
  'its',
  'our',
  'policy',
  'that',
  'the',
  'their',
  'there',
  'this',
  'what',
  'when',
  'where',
  'which',
  'who',
  'will',
  'with',
  'your',
]);

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasExoticObjectBrand(value) {
  const probes = [
    () => Date.prototype.getTime.call(value),
    () => Map.prototype.has.call(value, undefined),
    () => Set.prototype.has.call(value, undefined),
    () => RegExp.prototype.exec.call(value, ''),
  ];
  for (const probe of probes) {
    try {
      probe();
      return true;
    } catch {
      // Not this exotic built-in brand.
    }
  }
  return false;
}

function assertReadableObject(value, label) {
  if (value === null || value === undefined || typeof value !== 'object') {
    throw new TypeError(`${label} must be a non-null plain object.`);
  }
  let proto;
  try {
    if (Array.isArray(value)) {
      throw new TypeError(`${label} must not be an array.`);
    }
    proto = Object.getPrototypeOf(value);
  } catch (err) {
    if (
      err instanceof TypeError &&
      err.message === `${label} must not be an array.`
    ) {
      throw err;
    }
    throw new TypeError(`${label} is not readable.`);
  }
  if (
    (proto !== Object.prototype && proto !== null) ||
    hasExoticObjectBrand(value)
  ) {
    throw new TypeError(`${label} must be a non-null plain object.`);
  }
  return value;
}

function safeReadProp(obj, key, label) {
  try {
    if (!Object.hasOwn(obj, key)) {
      return undefined;
    }
    return obj[key];
  } catch {
    throw new TypeError(`Cannot read ${label}.${key}.`);
  }
}

function snapshotStringArray(value, label, maxLen = 256) {
  let len;
  try {
    if (!Array.isArray(value)) {
      throw new TypeError(`${label} must be an array.`);
    }
    len = value.length;
  } catch (err) {
    if (
      err instanceof TypeError &&
      err.message === `${label} must be an array.`
    ) {
      throw err;
    }
    throw new TypeError(`${label} is not readable.`);
  }
  if (
    typeof len !== 'number' ||
    Object.is(len, -0) ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > maxLen
  ) {
    throw new RangeError(
      `${label} length must be a safe integer between 0 and ${maxLen}.`
    );
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let hasIndex;
    let item;
    try {
      hasIndex = Object.hasOwn(value, i);
      item = hasIndex ? value[i] : undefined;
    } catch {
      throw new TypeError(`${label}[${i}] is not readable.`);
    }
    if (!hasIndex) {
      throw new TypeError(`${label} must not contain sparse holes.`);
    }
    if (typeof item !== 'string') {
      throw new TypeError(`${label}[${i}] must be a string.`);
    }
    out.push(item);
  }
  return out;
}

function safeOwnKeys(obj, label) {
  try {
    return Object.keys(obj);
  } catch {
    throw new TypeError(`Cannot enumerate keys of ${label}.`);
  }
}

export function validateTopK(value) {
  if (
    typeof value !== 'number' ||
    Object.is(value, -0) ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > 1000
  ) {
    throw new RangeError(
      'topK must be a positive safe integer between 1 and 1000.'
    );
  }
  return value;
}

function requireNonEmptyString(value, name) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${name} must be a non-empty string.`);
  }
  return value.trim();
}

export function extractQueryTerms(text, minLength = 3) {
  const tokens = String(text ?? '')
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  if (!tokens) return [];
  const seen = new Set();
  const kept = [];
  for (const token of tokens) {
    if (token.length < minLength) continue;
    if (STOPWORDS.has(token)) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    kept.push(token);
  }
  return kept;
}

export async function verifyPinnedImageFile(rawParams) {
  const params = assertReadableObject(rawParams, 'pin');
  const resolvedPath = path.resolve(
    requireNonEmptyString(safeReadProp(params, 'imagePath', 'pin'), 'imagePath')
  );
  const normalizedSha256 = requireNonEmptyString(
    safeReadProp(params, 'expectedSha256', 'pin'),
    'expectedSha256'
  ).toLowerCase();
  const normalizedStateRoot = requireNonEmptyString(
    safeReadProp(params, 'expectedStateRoot', 'pin'),
    'expectedStateRoot'
  );

  if (!HEX_64_RE.test(normalizedSha256)) {
    throw new RangeError(
      'expectedSha256 must be a 64-character lowercase hex SHA-256 digest.'
    );
  }
  if (!STATE_ROOT_RE.test(normalizedStateRoot)) {
    throw new RangeError(
      'expectedStateRoot must match sha256-<64 lowercase hex>.'
    );
  }

  const bytes = await readFile(resolvedPath);
  const actualSha256 = createHash('sha256').update(bytes).digest('hex');
  if (actualSha256 !== normalizedSha256) {
    throw new Error(
      `PIN_SHA256_MISMATCH: image SHA-256 ${actualSha256} does not match pinned ${normalizedSha256}.`
    );
  }

  const image = mountKnowledgeImageV5(bytes);
  if (image.stateRoot !== normalizedStateRoot) {
    throw new Error(
      `PIN_STATE_ROOT_MISMATCH: image stateRoot ${image.stateRoot} does not match pinned ${normalizedStateRoot}.`
    );
  }

  return {
    imagePath: resolvedPath,
    byteSha256: actualSha256,
    stateRoot: image.stateRoot,
    image,
  };
}

/**
 * Minimal deterministic StateGraph compiler matching @langchain/langgraph's
 * node(state) => partialUpdate and conditional-edge semantics so this example
 * runs offline with zero external package downloads. README.md shows the exact
 * drop-in wiring for `@langchain/langgraph`'s `StateGraph`.
 */
export function compileStateGraph(rawSpec) {
  const spec = assertReadableObject(rawSpec, 'graphSpec');
  const safeNodes = assertReadableObject(
    safeReadProp(spec, 'nodes', 'graphSpec'),
    'nodes'
  );
  const safeEdges = assertReadableObject(
    safeReadProp(spec, 'edges', 'graphSpec'),
    'edges'
  );
  const rawConditional = safeReadProp(spec, 'conditionalEdges', 'graphSpec');
  const safeConditional = assertReadableObject(
    rawConditional === undefined ? {} : rawConditional,
    'conditionalEdges'
  );
  const startNode = requireNonEmptyString(
    safeReadProp(spec, 'entryNode', 'graphSpec'),
    'entryNode'
  );
  const rawMaxSteps = safeReadProp(spec, 'maxSteps', 'graphSpec');
  const maxSteps = rawMaxSteps === undefined ? 16 : rawMaxSteps;
  if (
    typeof maxSteps !== 'number' ||
    Object.is(maxSteps, -0) ||
    !Number.isSafeInteger(maxSteps) ||
    maxSteps < 1
  ) {
    throw new RangeError('maxSteps must be a positive safe integer.');
  }

  return {
    async invoke(rawInput) {
      const input = assertReadableObject(rawInput, 'input');
      const question = requireNonEmptyString(
        safeReadProp(input, 'question', 'input'),
        'input.question'
      );
      const rawSteps = safeReadProp(input, 'steps', 'input');
      const initialSteps =
        rawSteps === undefined
          ? []
          : snapshotStringArray(rawSteps, 'input.steps');

      let state = {
        question,
        documents: [],
        receiptId: null,
        receiptVerified: false,
        receiptMeta: null,
        v5QueryRoots: null,
        grade: null,
        answer: null,
        disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
        steps: initialSteps,
      };

      let current = startNode;
      let count = 0;

      while (current !== '__end__') {
        count += 1;
        if (count > maxSteps) {
          throw new Error(`Graph exceeded maxSteps (${maxSteps}).`);
        }
        const nodeFn = safeReadProp(safeNodes, current, 'nodes');
        if (typeof nodeFn !== 'function') {
          throw new Error(`Unknown graph node "${current}".`);
        }
        const rawPatch = await nodeFn(state);
        const patch = assertReadableObject(rawPatch, `patch(${current})`);
        const nextState = { ...state };
        for (const key of safeOwnKeys(patch, `patch(${current})`)) {
          if (
            key === '__proto__' ||
            key === 'constructor' ||
            key === 'prototype'
          ) {
            throw new TypeError(
              `Disallowed state key "${key}" in patch(${current}).`
            );
          }
          const val = safeReadProp(patch, key, `patch(${current})`);
          if (key === 'steps') {
            const addedSteps = snapshotStringArray(
              val,
              `patch(${current}).steps`
            );
            nextState.steps = [...state.steps, ...addedSteps];
          } else {
            nextState[key] = val;
          }
        }
        state = nextState;

        const router = safeReadProp(
          safeConditional,
          current,
          'conditionalEdges'
        );
        if (typeof router === 'function') {
          current = router(state);
        } else {
          const next = safeReadProp(safeEdges, current, 'edges');
          current = typeof next === 'string' ? next : '__end__';
        }
      }

      return state;
    },
  };
}

/**
 * Builds verified LangGraph-compatible nodes over @knolo/langchain's
 * KnoLoRetriever and @knolo/tools's KnoloOpenClawService.
 *
 * Fails closed at creation time if the V5 Knowledge Image fails SHA-256,
 * stateRoot, or policy verification.
 */
export async function createKnoloLangGraphNodes(rawConfig) {
  const cfg = assertReadableObject(rawConfig, 'config');
  const imagePath = path.resolve(
    requireNonEmptyString(
      safeReadProp(cfg, 'imagePath', 'config'),
      'config.imagePath'
    )
  );
  const expectedSha256 = requireNonEmptyString(
    safeReadProp(cfg, 'sha256', 'config'),
    'config.sha256'
  ).toLowerCase();
  const expectedStateRoot = requireNonEmptyString(
    safeReadProp(cfg, 'stateRoot', 'config'),
    'config.stateRoot'
  );
  const policyPath = path.resolve(
    requireNonEmptyString(
      safeReadProp(cfg, 'policyPath', 'config'),
      'config.policyPath'
    )
  );
  const auditDir = path.resolve(
    requireNonEmptyString(
      safeReadProp(cfg, 'auditDir', 'config'),
      'config.auditDir'
    )
  );
  const rawMountId = safeReadProp(cfg, 'mountId', 'config');
  const mountId = requireNonEmptyString(
    rawMountId === undefined ? 'pinned-demo' : rawMountId,
    'config.mountId'
  );
  const rawAgentId = safeReadProp(cfg, 'agentId', 'config');
  const agentId = requireNonEmptyString(
    rawAgentId === undefined ? 'langgraph-agent' : rawAgentId,
    'config.agentId'
  );
  const rawPrincipal = safeReadProp(cfg, 'principal', 'config');
  const principal = requireNonEmptyString(
    rawPrincipal === undefined ? 'mcp:reader' : rawPrincipal,
    'config.principal'
  );
  const rawTopK = safeReadProp(cfg, 'topK', 'config');
  const topK = validateTopK(rawTopK === undefined ? 4 : rawTopK);
  const customGrader = safeReadProp(cfg, 'gradeFn', 'config');
  if (customGrader !== undefined && typeof customGrader !== 'function') {
    throw new TypeError('config.gradeFn must be a function when provided.');
  }

  // 1. Fail-closed verification of pinned V5 image bytes and stateRoot.
  const pinned = await verifyPinnedImageFile({
    imagePath,
    expectedSha256,
    expectedStateRoot,
  });

  // 2. Initialize policy-enforcing, receipt-writing Knolo tools service.
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: mountId,
        path: pinned.imagePath,
        sha256: pinned.byteSha256,
        stateRoot: pinned.stateRoot,
        policyPath,
        agents: [agentId],
        principal,
      },
    ],
  });

  // 3. Construct @knolo/langchain KnoLoRetriever on the verified pinned V5 image.
  const retriever = new KnoLoRetriever({
    image: pinned.image,
    topK,
  });

  async function retrieve(state) {
    const safeState = assertReadableObject(state, 'state');
    const question = requireNonEmptyString(
      safeReadProp(safeState, 'question', 'state'),
      'state.question'
    );

    // Re-check image bytes against pin before querying (fail-closed on drift).
    const livePin = await verifyPinnedImageFile({
      imagePath: pinned.imagePath,
      expectedSha256: pinned.byteSha256,
      expectedStateRoot: pinned.stateRoot,
    });

    // Write policy-authorized query receipt via @knolo/tools first.
    const searchResult = await service.search(
      {
        query: question,
        imageIds: [mountId],
        limit: topK,
      },
      { agentId }
    );

    const receiptEntry =
      safeIsArray(searchResult.receipts) && searchResult.receipts.length > 0
        ? searchResult.receipts[0]
        : null;
    if (!receiptEntry || !RECEIPT_ID_RE.test(receiptEntry.receiptId)) {
      throw new Error('Knolo search did not return a valid query receipt id.');
    }
    if (receiptEntry.stateRoot !== livePin.stateRoot) {
      throw new Error(
        `RECEIPT_STATE_ROOT_MISMATCH: receipt stateRoot ${receiptEntry.stateRoot} does not match pinned ${livePin.stateRoot}.`
      );
    }

    // Retrieve LangChain Document[] through @knolo/langchain's KnoLoRetriever.
    // V5 EQL SEARCH matches every space-separated term as a substring, so pass
    // normalized keywords (falling back to single matched terms if needed).
    const terms = extractQueryTerms(question);
    const eqlQuery = terms.length > 0 ? terms.join(' ') : question;
    let documents = await retriever.getRelevantDocuments(eqlQuery);
    if (documents.length === 0 && terms.length > 1) {
      const seenDocIds = new Set();
      const collected = [];
      for (const term of terms) {
        const partialDocs = await retriever.getRelevantDocuments(term);
        for (const doc of partialDocs) {
          if (!seenDocIds.has(doc.metadata.id)) {
            seenDocIds.add(doc.metadata.id);
            collected.push(doc);
          }
          if (collected.length >= topK) break;
        }
        if (collected.length >= topK) break;
      }
      documents = collected;
    }

    // Cross-check every LangChain Document's V5 root against the pin.
    for (const doc of documents) {
      const docStateRoot = doc?.metadata?.v5Query?.stateRoot;
      if (docStateRoot !== livePin.stateRoot) {
        throw new Error(
          `RETRIEVER_STATE_ROOT_MISMATCH: KnoLoRetriever document stateRoot ${String(docStateRoot)} does not match pinned ${livePin.stateRoot}.`
        );
      }
    }

    const firstV5 = documents[0]?.metadata?.v5Query ?? null;
    const v5QueryRoots = firstV5
      ? {
          version: firstV5.version,
          stateRoot: firstV5.stateRoot,
          planRoot: firstV5.planRoot,
          resultRoot: firstV5.resultRoot,
        }
      : {
          version: 1,
          stateRoot: receiptEntry.stateRoot,
          planRoot: receiptEntry.planRoot,
          resultRoot: receiptEntry.resultRoot,
        };

    return {
      documents,
      receiptId: receiptEntry.receiptId,
      receiptVerified: false,
      v5QueryRoots,
      receiptMeta: {
        imageId: receiptEntry.imageId,
        byteSha256: livePin.byteSha256,
        stateRoot: receiptEntry.stateRoot,
        planRoot: receiptEntry.planRoot,
        resultRoot: receiptEntry.resultRoot,
        match: receiptEntry.match,
        auditFile: path.join(auditDir, `${receiptEntry.receiptId}.json`),
      },
      steps: ['retrieve'],
    };
  }

  async function verifyReceipt(state) {
    const safeState = assertReadableObject(state, 'state');
    const receiptId = safeReadProp(safeState, 'receiptId', 'state');
    if (typeof receiptId !== 'string' || !RECEIPT_ID_RE.test(receiptId)) {
      throw new Error('Cannot verify missing or malformed receiptId.');
    }
    // Replays query and verifies digest, byteSha256, stateRoot, and policy.
    await service.verifyReceipt(receiptId);
    return {
      receiptVerified: true,
      disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
      steps: ['verifyReceipt'],
    };
  }

  async function grade(state) {
    const safeState = assertReadableObject(state, 'state');
    const receiptVerified = safeReadProp(safeState, 'receiptVerified', 'state');
    const docs = safeReadProp(safeState, 'documents', 'state');
    const question = safeReadProp(safeState, 'question', 'state');

    if (receiptVerified !== true) {
      throw new Error(
        'Refusing to grade documents without a verified receipt.'
      );
    }
    if (!safeIsArray(docs) || docs.length === 0) {
      return {
        grade: 'insufficient',
        steps: ['grade'],
      };
    }

    if (customGrader) {
      const verdict = await customGrader(safeState);
      return {
        grade: verdict === 'supported' ? 'supported' : 'insufficient',
        steps: ['grade'],
      };
    }

    const qTerms = new Set(extractQueryTerms(question));
    const hasOverlap = docs.some((doc) => {
      const content =
        doc && typeof doc.pageContent === 'string' ? doc.pageContent : '';
      const docTerms = extractQueryTerms(content);
      return docTerms.some((term) => qTerms.has(term));
    });

    return {
      grade: hasOverlap ? 'supported' : 'insufficient',
      steps: ['grade'],
    };
  }

  function answer(state) {
    const safeState = assertReadableObject(state, 'state');
    const docs = safeReadProp(safeState, 'documents', 'state');
    const receiptId = safeReadProp(safeState, 'receiptId', 'state');
    const receiptVerified = safeReadProp(safeState, 'receiptVerified', 'state');
    const receiptMeta = safeReadProp(safeState, 'receiptMeta', 'state');
    if (receiptVerified !== true) {
      throw new Error('Refusing to answer without a verified receipt.');
    }
    const safeDocs = safeIsArray(docs) ? docs : [];
    const citations = safeDocs.map((doc) => ({
      objectId: doc.metadata.id,
      kind: doc.metadata.kind,
      stateRoot: doc.metadata.v5Query.stateRoot,
    }));
    const text = safeDocs
      .map((doc) => String(doc.pageContent).trim())
      .filter((chunk) => chunk.length > 0)
      .join('\n\n');

    return {
      answer: {
        status: 'answered',
        text,
        citations,
        receiptId,
        receiptVerified: true,
        stateRoot: receiptMeta.stateRoot,
        byteSha256: receiptMeta.byteSha256,
        disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
      },
      steps: ['answer'],
    };
  }

  function abstain(state) {
    const safeState = assertReadableObject(state, 'state');
    const receiptId = safeReadProp(safeState, 'receiptId', 'state');
    const receiptVerified = safeReadProp(safeState, 'receiptVerified', 'state');
    const receiptMeta = safeReadProp(safeState, 'receiptMeta', 'state');
    if (receiptVerified !== true) {
      throw new Error('Refusing to abstain without a verified receipt.');
    }
    return {
      answer: {
        status: 'abstained',
        text: 'No supporting evidence was found in the pinned Knowledge Image.',
        citations: [],
        receiptId,
        receiptVerified: true,
        stateRoot: receiptMeta.stateRoot,
        byteSha256: receiptMeta.byteSha256,
        disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
      },
      steps: ['abstain'],
    };
  }

  function routeAfterGrade(state) {
    const safeState = assertReadableObject(state, 'state');
    return safeReadProp(safeState, 'grade', 'state') === 'supported'
      ? 'answer'
      : 'abstain';
  }

  return {
    pinned: {
      imagePath: pinned.imagePath,
      byteSha256: pinned.byteSha256,
      stateRoot: pinned.stateRoot,
      mountId,
    },
    retriever,
    service,
    nodes: {
      retrieve,
      verifyReceipt,
      grade,
      answer,
      abstain,
    },
    routeAfterGrade,
  };
}

export async function createVerifiedRetrievalGraph(config) {
  const bundle = await createKnoloLangGraphNodes(config);
  const graph = compileStateGraph({
    entryNode: 'retrieve',
    nodes: bundle.nodes,
    edges: {
      retrieve: 'verifyReceipt',
      verifyReceipt: 'grade',
      answer: '__end__',
      abstain: '__end__',
    },
    conditionalEdges: {
      grade: bundle.routeAfterGrade,
    },
  });
  return {
    ...bundle,
    invoke: (input) => graph.invoke(input),
  };
}
