// Event-driven LlamaIndex Workflows integration for Knolo (References #294).
//
// Models LlamaIndex Workflows' typed event progression offline without a live
// model API:
//   StartEvent -> RetrieveEvent -> ReceiptVerifiedEvent -> StopEvent
//
// Retrieval uses @knolo/llamaindex's KnoLoRetriever on a pinned V5 Knowledge
// Image while @knolo/tools writes and verifies a replayable query receipt
// (`qr_...`). Hosts using LlamaIndex Workflows over MCP stdio can instead
// attach `@knolo/mcp@0.2.7` using `mcp-config.json`.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { KnoLoRetriever } from '@knolo/llamaindex';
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
  if (typeof text !== 'string') return [];
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g);
  if (!tokens) return [];
  const seen = new Set();
  const kept = [];
  for (const token of tokens) {
    if (token.length < minLength || STOPWORDS.has(token) || seen.has(token)) {
      continue;
    }
    seen.add(token);
    kept.push(token);
  }
  return kept;
}

export async function verifyPinnedImage(rawParams) {
  const params = assertReadableObject(rawParams, 'pin');
  const resolvedPath = path.resolve(
    requireNonEmptyString(safeReadProp(params, 'imagePath', 'pin'), 'imagePath')
  );
  const sha256 = requireNonEmptyString(
    safeReadProp(params, 'expectedSha256', 'pin'),
    'expectedSha256'
  ).toLowerCase();
  const stateRoot = requireNonEmptyString(
    safeReadProp(params, 'expectedStateRoot', 'pin'),
    'expectedStateRoot'
  );
  if (!HEX_64_RE.test(sha256)) {
    throw new RangeError('expectedSha256 must be 64 lowercase hex characters.');
  }
  if (!STATE_ROOT_RE.test(stateRoot)) {
    throw new RangeError('expectedStateRoot must match sha256-<64 hex>.');
  }
  const bytes = await readFile(resolvedPath);
  const actualSha256 = createHash('sha256').update(bytes).digest('hex');
  if (actualSha256 !== sha256) {
    throw new Error(
      `PIN_SHA256_MISMATCH: actual ${actualSha256} !== pinned ${sha256}.`
    );
  }
  const image = mountKnowledgeImageV5(bytes);
  if (image.stateRoot !== stateRoot) {
    throw new Error(
      `PIN_STATE_ROOT_MISMATCH: actual ${image.stateRoot} !== pinned ${stateRoot}.`
    );
  }
  return {
    imagePath: resolvedPath,
    byteSha256: actualSha256,
    stateRoot,
    image,
  };
}

export class StartEvent {
  constructor(question) {
    this.type = 'StartEvent';
    this.question = requireNonEmptyString(question, 'question');
  }
}

export class RetrieveEvent {
  constructor(payload) {
    this.type = 'RetrieveEvent';
    this.question = payload.question;
    this.nodes = payload.nodes;
    this.receiptId = payload.receiptId;
    this.receiptMeta = payload.receiptMeta;
    this.v5QueryRoots = payload.v5QueryRoots;
  }
}

export class ReceiptVerifiedEvent {
  constructor(payload) {
    this.type = 'ReceiptVerifiedEvent';
    this.question = payload.question;
    this.nodes = payload.nodes;
    this.receiptId = payload.receiptId;
    this.receiptMeta = payload.receiptMeta;
    this.v5QueryRoots = payload.v5QueryRoots;
    this.receiptVerified = true;
  }
}

export class StopEvent {
  constructor(result) {
    this.type = 'StopEvent';
    this.result = result;
  }
}

/**
 * Creates an offline LlamaIndex Workflows-style event pipeline backed by
 * @knolo/llamaindex KnoLoRetriever and @knolo/tools receipt verification.
 */
export async function createKnoloWorkflow(rawConfig) {
  const cfg = assertReadableObject(rawConfig, 'config');
  const imagePath = path.resolve(
    requireNonEmptyString(
      safeReadProp(cfg, 'imagePath', 'config'),
      'config.imagePath'
    )
  );
  const sha256 = requireNonEmptyString(
    safeReadProp(cfg, 'sha256', 'config'),
    'config.sha256'
  ).toLowerCase();
  const stateRoot = requireNonEmptyString(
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
    rawMountId === undefined ? 'glama-demo' : rawMountId,
    'config.mountId'
  );
  const rawAgentId = safeReadProp(cfg, 'agentId', 'config');
  const agentId = requireNonEmptyString(
    rawAgentId === undefined ? 'llamaindex-workflow' : rawAgentId,
    'config.agentId'
  );
  const rawPrincipal = safeReadProp(cfg, 'principal', 'config');
  const principal = requireNonEmptyString(
    rawPrincipal === undefined ? 'mcp:reader' : rawPrincipal,
    'config.principal'
  );
  const rawTopK = safeReadProp(cfg, 'topK', 'config');
  const topK = validateTopK(rawTopK === undefined ? 3 : rawTopK);

  const pinned = await verifyPinnedImage({
    imagePath,
    expectedSha256: sha256,
    expectedStateRoot: stateRoot,
  });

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

  const retriever = new KnoLoRetriever({ image: pinned.image, topK });

  async function retrieveStep(event) {
    if (!(event instanceof StartEvent)) {
      throw new TypeError('retrieveStep expects a StartEvent.');
    }
    const livePin = await verifyPinnedImage({
      imagePath: pinned.imagePath,
      expectedSha256: pinned.byteSha256,
      expectedStateRoot: pinned.stateRoot,
    });

    const searchResult = await service.search(
      { query: event.question, imageIds: [mountId], limit: topK },
      { agentId }
    );
    const receipt =
      safeIsArray(searchResult.receipts) && searchResult.receipts.length > 0
        ? searchResult.receipts[0]
        : null;
    if (!receipt || !RECEIPT_ID_RE.test(receipt.receiptId)) {
      throw new Error('Knolo search did not produce a valid receipt id.');
    }
    if (receipt.stateRoot !== livePin.stateRoot) {
      throw new Error(
        `RECEIPT_STATE_ROOT_MISMATCH: ${receipt.stateRoot} !== ${livePin.stateRoot}.`
      );
    }

    const terms = extractQueryTerms(event.question);
    const eqlQuery = terms.length > 0 ? terms.join(' ') : event.question;
    let nodes = await retriever.retrieve(eqlQuery);
    if (nodes.length === 0 && terms.length > 1) {
      const seen = new Set();
      const collected = [];
      for (const term of terms) {
        const partial = await retriever.retrieve(term);
        for (const item of partial) {
          const objId = item?.node?.metadata?.id;
          if (objId && !seen.has(objId)) {
            seen.add(objId);
            collected.push(item);
          }
          if (collected.length >= topK) break;
        }
        if (collected.length >= topK) break;
      }
      nodes = collected;
    }

    for (const item of nodes) {
      const nodeRoot = item?.node?.metadata?.v5Query?.stateRoot;
      if (nodeRoot !== livePin.stateRoot) {
        throw new Error(
          `RETRIEVER_STATE_ROOT_MISMATCH: ${String(nodeRoot)} !== ${livePin.stateRoot}.`
        );
      }
    }

    const firstV5 = nodes[0]?.node?.metadata?.v5Query ?? null;
    const v5QueryRoots = firstV5
      ? {
          version: firstV5.version,
          stateRoot: firstV5.stateRoot,
          planRoot: firstV5.planRoot,
          resultRoot: firstV5.resultRoot,
        }
      : {
          version: 1,
          stateRoot: receipt.stateRoot,
          planRoot: receipt.planRoot,
          resultRoot: receipt.resultRoot,
        };

    return new RetrieveEvent({
      question: event.question,
      nodes,
      receiptId: receipt.receiptId,
      v5QueryRoots,
      receiptMeta: {
        imageId: receipt.imageId,
        byteSha256: livePin.byteSha256,
        stateRoot: receipt.stateRoot,
        planRoot: receipt.planRoot,
        resultRoot: receipt.resultRoot,
        match: receipt.match,
        auditFile: path.join(auditDir, `${receipt.receiptId}.json`),
      },
    });
  }

  async function verifyReceiptStep(event) {
    if (!(event instanceof RetrieveEvent)) {
      throw new TypeError('verifyReceiptStep expects a RetrieveEvent.');
    }
    await service.verifyReceipt(event.receiptId);
    return new ReceiptVerifiedEvent(event);
  }

  function finalizeStep(event) {
    if (!(event instanceof ReceiptVerifiedEvent) || !event.receiptVerified) {
      throw new TypeError(
        'finalizeStep expects a verified ReceiptVerifiedEvent.'
      );
    }
    const qTerms = new Set(extractQueryTerms(event.question));
    const relevantNodes = event.nodes.filter((item) => {
      const text = typeof item?.node?.text === 'string' ? item.node.text : '';
      return extractQueryTerms(text).some((term) => qTerms.has(term));
    });

    if (relevantNodes.length === 0) {
      return new StopEvent({
        status: 'abstained',
        text: 'No supporting evidence was found in the pinned Knowledge Image.',
        citations: [],
        receiptId: event.receiptId,
        receiptVerified: true,
        stateRoot: event.receiptMeta.stateRoot,
        byteSha256: event.receiptMeta.byteSha256,
        v5QueryRoots: event.v5QueryRoots,
        disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
      });
    }

    return new StopEvent({
      status: 'answered',
      text: relevantNodes.map((item) => item.node.text.trim()).join('\n\n'),
      citations: relevantNodes.map((item) => ({
        objectId: item.node.metadata.id,
        kind: item.node.metadata.kind,
        stateRoot: item.node.metadata.v5Query.stateRoot,
      })),
      receiptId: event.receiptId,
      receiptVerified: true,
      stateRoot: event.receiptMeta.stateRoot,
      byteSha256: event.receiptMeta.byteSha256,
      v5QueryRoots: event.v5QueryRoots,
      disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
    });
  }

  async function run(rawInput) {
    const input = assertReadableObject(rawInput, 'input');
    const question = safeReadProp(input, 'question', 'input');
    const events = [];
    const start = new StartEvent(question);
    events.push(start.type);
    const retrieved = await retrieveStep(start);
    events.push(retrieved.type);
    const verified = await verifyReceiptStep(retrieved);
    events.push(verified.type);
    const stopped = finalizeStep(verified);
    events.push(stopped.type);
    return {
      events,
      receiptMeta: retrieved.receiptMeta,
      nodes: retrieved.nodes,
      result: stopped.result,
    };
  }

  return {
    pinned: {
      imagePath: pinned.imagePath,
      byteSha256: pinned.byteSha256,
      stateRoot: pinned.stateRoot,
      mountId,
    },
    steps: {
      retrieveStep,
      verifyReceiptStep,
      finalizeStep,
    },
    run,
  };
}
