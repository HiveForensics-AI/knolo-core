import type { Pack } from './pack.runtime.js';
import type { QueryOptions, QueryWithPlanResult } from './query.js';
import { queryWithPlan } from './query.js';
import { createPackFingerprint } from './semantic/sidecar.js';
import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';
import { normalize } from './tokenize.js';

export type ReceiptDecision = 'answer' | 'clarify' | 'abstain';
export type EvidenceSpan = {
  blockId: number;
  source?: string;
  start: number;
  end: number;
  text: string;
};
export type QueryReceipt = {
  version: 'receipt-v1';
  packDigest: string;
  manifestDigest?: string;
  engine: 'knolo-core';
  analyzer?: { id: string; digest: string };
  normalizedQuery: string;
  plan: QueryWithPlanResult['plan'];
  hits: Array<{
    blockId: number;
    score: number;
    source?: string;
    namespace?: string;
    lexicalScore?: number;
    semanticScore?: number;
    blendedScore?: number;
    sourceDigest?: string;
    spans: EvidenceSpan[];
  }>;
  answerability: number;
  decision: ReceiptDecision;
  reasons: string[];
  replayHash: string;
  verified: boolean;
};

export type ReceiptOptions = QueryOptions & {
  policy?: { minAnswerability?: number; onEmpty?: ReceiptDecision };
};

export function queryWithReceipt(
  pack: Pack,
  query: string,
  options: ReceiptOptions = {}
): { hits: QueryWithPlanResult['hits']; receipt: QueryReceipt } {
  const { policy, ...queryOptions } = options;
  const result = queryWithPlan(pack, query, queryOptions);
  const answerability = calculateAnswerability(result.hits);
  const threshold = policy?.minAnswerability ?? 0.35;
  const decision: ReceiptDecision =
    result.hits.length === 0
      ? (policy?.onEmpty ?? 'abstain')
      : answerability >= threshold
        ? 'answer'
        : 'clarify';
  const reasons =
    result.hits.length === 0
      ? ['no-grounded-candidates']
      : decision === 'clarify'
        ? ['low-answerability']
        : [];
  const hits = result.hits.map((hit) => ({
    blockId: hit.blockId,
    score: hit.score,
    source: hit.source,
    namespace: hit.namespace,
    lexicalScore: hit.evidence?.lexicalScore,
    semanticScore: hit.evidence?.semanticScore,
    blendedScore: hit.evidence?.blendedScore,
    sourceDigest: sourceDigest(pack, hit.blockId),
    spans: [makeEvidenceSpan(pack, hit.blockId, query)],
  }));
  const partial = {
    version: 'receipt-v1' as const,
    packDigest: packDigest(pack),
    manifestDigest: pack.meta.manifestDigest,
    engine: 'knolo-core' as const,
    analyzer: result.plan.analyzer,
    normalizedQuery: normalize(query).replace(/\s+/g, ' ').trim(),
    plan: result.plan,
    hits,
    answerability,
    decision,
    reasons,
  };
  const replayHash = `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(partial)))}`;
  return {
    hits: result.hits,
    receipt: { ...partial, replayHash, verified: true },
  };
}

export function verifyReceipt(receipt: QueryReceipt, pack: Pack): void {
  if (!isRecordSafe(receipt)) {
    throw new Error('Unsupported receipt version. receipt must be an object.');
  }
  if (
    !own(receipt, 'version') ||
    ownValue(receipt, 'version') !== 'receipt-v1'
  ) {
    throw new Error(
      'Unsupported receipt version. version must be "receipt-v1".'
    );
  }
  const expectedPackDigest = packDigest(pack);
  const receiptPackDigest = ownValue(receipt, 'packDigest');
  if (!own(receipt, 'packDigest') || receiptPackDigest !== expectedPackDigest) {
    throw new Error(
      `Receipt pack digest mismatch: expected ${expectedPackDigest}, got ${formatValueSafe(receiptPackDigest)}.`
    );
  }
  const manifestDigest = ownValue(receipt, 'manifestDigest');
  if (
    own(receipt, 'manifestDigest') &&
    manifestDigest !== undefined &&
    manifestDigest !== pack.meta.manifestDigest
  ) {
    throw new Error('Receipt manifest digest mismatch.');
  }
  const hits = ownValue(receipt, 'hits');
  if (!own(receipt, 'hits') || !isArraySafe(hits)) {
    throw new Error('Receipt hits must be an array.');
  }
  const hitsLength = arrayLengthSafe(hits);
  if (hitsLength === null) {
    throw new Error('Receipt hits must be an array.');
  }
  for (let i = 0; i < hitsLength; i += 1) {
    if (!own(hits, i)) {
      throw new Error(
        `Receipt hits must not be sparse. hits[${i}] must not be a sparse hole.`
      );
    }
    const hit = ownValue(hits, i);
    if (!isRecordSafe(hit)) {
      throw new Error(
        `Receipt hit must be an object. hits[${i}] must be an object.`
      );
    }
    const blockId = ownValue(hit, 'blockId');
    if (
      !own(hit, 'blockId') ||
      !isNonNegativeSafeInt(blockId) ||
      blockId >= pack.blocks.length
    ) {
      throw new Error(
        `Receipt references invalid block ${formatValueSafe(blockId)}.`
      );
    }
    const hitSourceDigest = ownValue(hit, 'sourceDigest');
    if (
      !own(hit, 'sourceDigest') ||
      hitSourceDigest !== sourceDigest(pack, blockId)
    ) {
      throw new Error(`Receipt source digest mismatch for block ${blockId}.`);
    }
    const spans = ownValue(hit, 'spans');
    if (!own(hit, 'spans') || !isArraySafe(spans)) {
      throw new Error(`Receipt spans must be an array for block ${blockId}.`);
    }
    const spansLength = arrayLengthSafe(spans);
    if (spansLength === null) {
      throw new Error(`Receipt spans must be an array for block ${blockId}.`);
    }
    const block = pack.blocks[blockId];
    for (let j = 0; j < spansLength; j += 1) {
      const spanPath = `hits[${i}].spans[${j}]`;
      const spanPrefix = `Receipt evidence span mismatch for block ${blockId}.`;
      if (!own(spans, j)) {
        throw new Error(`${spanPrefix} ${spanPath} must not be a sparse hole.`);
      }
      const span = ownValue(spans, j);
      if (!isRecordSafe(span)) {
        throw new Error(`${spanPrefix} ${spanPath} must be an object.`);
      }
      const start = ownValue(span, 'start');
      if (!own(span, 'start') || !isNonNegativeSafeInt(start)) {
        throw new Error(
          `${spanPrefix} ${spanPath}.start must be a non-negative safe integer.`
        );
      }
      const end = ownValue(span, 'end');
      if (!own(span, 'end') || !isNonNegativeSafeInt(end)) {
        throw new Error(
          `${spanPrefix} ${spanPath}.end must be a non-negative safe integer.`
        );
      }
      if (end < start) {
        throw new Error(
          `${spanPrefix} ${spanPath}.end (${end}) is less than start (${start}).`
        );
      }
      if (end > block.length) {
        throw new Error(
          `${spanPrefix} ${spanPath}.end (${end}) exceeds block length (${block.length}).`
        );
      }
      const text = ownValue(span, 'text');
      if (!own(span, 'text') || typeof text !== 'string') {
        throw new Error(`${spanPrefix} ${spanPath}.text must be a string.`);
      }
      if (text !== block.slice(start, end)) {
        throw new Error(
          `${spanPrefix} ${spanPath}.text does not match the block slice.`
        );
      }
    }
  }
  let replayHash: unknown;
  let expected: string;
  try {
    if (!own(receipt, 'replayHash')) {
      throw new Error('Receipt replay hash mismatch.');
    }
    const { replayHash: rh, verified, ...partial } = receipt;
    void verified;
    replayHash = rh;
    expected = `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(partial)))}`;
  } catch {
    throw new Error('Receipt replay hash mismatch.');
  }
  if (replayHash !== expected) {
    throw new Error('Receipt replay hash mismatch.');
  }
}

function formatValueSafe(value: unknown): string {
  try {
    if (typeof value === 'symbol') return value.toString();
    return String(value);
  } catch {
    return '(unprintable)';
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isRecordSafe(value: unknown): value is Record<string, unknown> {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  } catch {
    return false;
  }
}

function own(value: object, key: PropertyKey): boolean {
  try {
    return Object.prototype.hasOwnProperty.call(value, key);
  } catch {
    return false;
  }
}

function ownValue(value: object, key: PropertyKey): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(value, key)
      ? (value as Record<PropertyKey, unknown>)[key]
      : undefined;
  } catch {
    return undefined;
  }
}

function arrayLengthSafe(value: unknown[]): number | null {
  try {
    const length = value.length;
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      Object.is(length, -0)
    ) {
      return null;
    }
    return length;
  } catch {
    return null;
  }
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

export function packDigest(pack: Pack): string {
  // Use the mounted retrieval state rather than trusting the container's
  // stored digest. Packs are mutable in memory, and receipts must not remain
  // valid after postings, chunks, metadata, or other retrieval inputs change.
  const retrievalState = {
    meta: { ...pack.meta, packDigest: undefined },
    blocks: pack.blocks,
    headings: pack.headings ?? [],
    docIds: pack.docIds ?? [],
    namespaces: pack.namespaces ?? [],
    blockTokenLens: pack.blockTokenLens ?? [],
    chunks: pack.chunks ?? [],
    lexicon: Array.from(pack.lexicon.entries()),
    postings: Array.from(pack.postings),
    // query() prefers the VQF lexical index over the legacy postings when
    // one is attached, so it is a retrieval input like the postings.
    // Omit the field when absent so digests of packs without an index
    // stay unchanged.
    ...(pack.vqfLexicalIndex
      ? { vqfLexicalIndex: Array.from(pack.vqfLexicalIndex) }
      : {}),
    semantic: pack.semantic
      ? {
          ...pack.semantic,
          vecs: Array.from(pack.semantic.vecs),
          scales: pack.semantic.scales
            ? Array.from(pack.semantic.scales)
            : undefined,
        }
      : null,
    claimGraph: pack.claimGraph ?? null,
  };
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(retrievalState)))}`;
}

function sourceDigest(pack: Pack, blockId: number): string {
  return `sha256-${sha256Hex(getTextEncoder().encode(`${pack.docIds?.[blockId] ?? ''}\n${pack.blocks[blockId] ?? ''}`))}`;
}
function calculateAnswerability(hits: Array<{ score: number }>): number {
  if (!hits.length) return 0;
  const top = Math.max(0, hits[0].score);
  return Math.max(0, Math.min(1, top / (top + 1)));
}
function makeEvidenceSpan(
  pack: Pack,
  blockId: number,
  query: string
): EvidenceSpan {
  const text = pack.blocks[blockId] ?? '';
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const needle = terms[0] ?? '';
  // Match case-insensitively on the block itself so offsets index `text`. Lowercasing first
  // shifts offsets when a character changes length (U+0130 becomes two code units) and
  // toLocaleLowerCase() makes the span depend on the host locale.
  const match = needle
    ? new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu').exec(text)
    : null;
  const start = match ? match.index : 0;
  const end = match ? start + match[0].length : text.length;
  return {
    blockId,
    source: pack.docIds?.[blockId] ?? undefined,
    start,
    end,
    text: text.slice(start, end),
  };
}
