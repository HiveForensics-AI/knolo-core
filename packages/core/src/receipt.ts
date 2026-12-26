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
  if (!isPlainRecord(receipt)) {
    throw new Error('Unsupported receipt version.');
  }
  const snapped = snapshotReceiptTree(receipt) as Record<string, unknown>;
  if (ownField(snapped, 'version') !== 'receipt-v1') {
    throw new Error('Unsupported receipt version.');
  }
  const expectedPackDigest = packDigest(pack);
  const receiptPackDigest = ownField(snapped, 'packDigest');
  if (
    !own(snapped, 'packDigest') ||
    receiptPackDigest !== expectedPackDigest
  ) {
    throw new Error(
      `Receipt pack digest mismatch: expected ${expectedPackDigest}, got ${receiptPackDigest}.`
    );
  }
  const manifestDigest = ownField(snapped, 'manifestDigest');
  if (
    manifestDigest !== undefined &&
    manifestDigest !== pack.meta.manifestDigest
  ) {
    throw new Error('Receipt manifest digest mismatch.');
  }
  const hits = ownField(snapped, 'hits');
  if (!Array.isArray(hits)) {
    throw new Error('Receipt hits must be an array.');
  }
  for (let i = 0; i < hits.length; i += 1) {
    if (!own(hits, i)) {
      throw new Error('Receipt hits must not be sparse.');
    }
    const hit = hits[i];
    if (!isPlainRecord(hit)) {
      throw new Error('Receipt hit must be an object.');
    }
    const blockId = ownField(hit, 'blockId');
    if (
      !own(hit, 'blockId') ||
      !isNonNegativeSafeInt(blockId) ||
      blockId >= pack.blocks.length
    ) {
      throw new Error(
        `Receipt references invalid block ${String(blockId)}.`
      );
    }
    const hitSourceDigest = ownField(hit, 'sourceDigest');
    if (
      !own(hit, 'sourceDigest') ||
      hitSourceDigest !== sourceDigest(pack, blockId)
    ) {
      throw new Error(
        `Receipt source digest mismatch for block ${blockId}.`
      );
    }
    const spans = ownField(hit, 'spans');
    if (!Array.isArray(spans)) {
      throw new Error(
        `Receipt spans must be an array for block ${blockId}.`
      );
    }
    const block = pack.blocks[blockId];
    for (let j = 0; j < spans.length; j += 1) {
      if (!own(spans, j)) {
        throw new Error(
          `Receipt evidence span mismatch for block ${blockId}.`
        );
      }
      const span = spans[j];
      const start = isPlainRecord(span) ? ownField(span, 'start') : undefined;
      const end = isPlainRecord(span) ? ownField(span, 'end') : undefined;
      const text = isPlainRecord(span) ? ownField(span, 'text') : undefined;
      if (
        !isPlainRecord(span) ||
        !own(span, 'start') ||
        !own(span, 'end') ||
        !own(span, 'text') ||
        !isNonNegativeSafeInt(start) ||
        !isNonNegativeSafeInt(end) ||
        end < start ||
        end > block.length ||
        typeof text !== 'string' ||
        text !== block.slice(start, end)
      ) {
        throw new Error(
          `Receipt evidence span mismatch for block ${blockId}.`
        );
      }
    }
  }
  const { replayHash, verified, ...partial } = snapped;
  const expected = `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(partial)))}`;
  if (!own(snapped, 'replayHash') || replayHash !== expected) {
    throw new Error('Receipt replay hash mismatch.');
  }
  void verified;
}

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

function snapshotReceiptTree(
  value: unknown,
  seen = new WeakSet<object>()
): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new Error('Receipt replay hash mismatch.');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (let i = 0; i < value.length; i += 1) {
        if (!own(value, i)) {
          throw new Error('Receipt hits must not be sparse.');
        }
        out.push(snapshotReceiptTree(value[i], seen));
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error('Receipt hit must be an object.');
    }
    if (own(value, 'toJSON')) {
      throw new Error('Receipt replay hash mismatch.');
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        configurable: true,
        enumerable: true,
        value: snapshotReceiptTree(value[key], seen),
        writable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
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
