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

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

const MAX_RECEIPT_DEPTH = 64;
const VALID_DECISIONS: Readonly<Record<string, true>> = Object.freeze(
  Object.assign(Object.create(null), {
    answer: true,
    clarify: true,
    abstain: true,
  })
);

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

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    let parent: object | null;
    try {
      parent = Object.getPrototypeOf(proto);
    } catch {
      return false;
    }
    if (parent !== null) return false;
  }
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) {
    return false;
  }
  if (value instanceof Error) return false;
  try {
    if (own(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function defineOwnData(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function snapshotReceiptNode(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): unknown {
  if (depth > MAX_RECEIPT_DEPTH) {
    throw new Error('Receipt exceeds maximum nesting depth.');
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value !== 'object') {
    throw new Error('Receipt contains unsupported value.');
  }
  if (seen.has(value)) {
    throw new Error('Receipt must not contain circular references.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len) {
          throw new Error('Receipt array mutated during verification.');
        }
        if (!own(value, i)) {
          throw new Error('Receipt arrays must not be sparse.');
        }
        out.push(snapshotReceiptNode(value[i], depth + 1, seen));
      }
      if (value.length !== len) {
        throw new Error('Receipt array mutated during verification.');
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error('Receipt must contain plain objects.');
    }
    if (own(value, 'toJSON')) {
      throw new Error('Receipt objects must not define toJSON.');
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      defineOwnData(out, key, snapshotReceiptNode(value[key], depth + 1, seen));
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function queryWithReceipt(
  pack: Pack,
  query: string,
  options: ReceiptOptions = {}
): { hits: QueryWithPlanResult['hits']; receipt: QueryReceipt } {
  if (!isPlainRecord(options)) {
    throw new TypeError('queryWithReceipt options must be a plain object.');
  }
  const optRecord = options as unknown as Record<string, unknown>;
  const queryOptions: Record<string, unknown> = {};
  let rawPolicy: unknown = undefined;
  for (const key of Object.keys(optRecord)) {
    if (key === 'policy') {
      rawPolicy = optRecord[key];
    } else {
      defineOwnData(queryOptions, key, optRecord[key]);
    }
  }
  let threshold = 0.35;
  let onEmpty: ReceiptDecision = 'abstain';
  if (rawPolicy !== undefined) {
    if (!isPlainRecord(rawPolicy)) {
      throw new TypeError('queryWithReceipt policy must be a plain object.');
    }
    if (own(rawPolicy, 'minAnswerability')) {
      const rawThreshold = rawPolicy.minAnswerability;
      if (rawThreshold !== undefined) {
        if (
          typeof rawThreshold !== 'number' ||
          !Number.isFinite(rawThreshold) ||
          rawThreshold < 0 ||
          rawThreshold > 1 ||
          Object.is(rawThreshold, -0)
        ) {
          throw new RangeError(
            'queryWithReceipt policy.minAnswerability must be a finite number in [0, 1].'
          );
        }
        threshold = rawThreshold;
      }
    }
    if (own(rawPolicy, 'onEmpty')) {
      const rawOnEmpty = rawPolicy.onEmpty;
      if (rawOnEmpty !== undefined) {
        if (typeof rawOnEmpty !== 'string' || !own(VALID_DECISIONS, rawOnEmpty)) {
          throw new TypeError(
            'queryWithReceipt policy.onEmpty must be answer, clarify, or abstain.'
          );
        }
        onEmpty = rawOnEmpty as ReceiptDecision;
      }
    }
  }
  const result = queryWithPlan(pack, query, queryOptions as QueryOptions);
  const answerability = calculateAnswerability(result.hits);
  const decision: ReceiptDecision =
    result.hits.length === 0
      ? onEmpty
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
  const snapObj = snapshotReceiptNode(receipt) as Record<string, unknown>;
  const snap = snapObj as unknown as QueryReceipt;
  if (!own(snap, 'version') || snap.version !== 'receipt-v1') {
    throw new Error('Unsupported receipt version.');
  }
  const expectedPackDigest = packDigest(pack);
  if (!own(snap, 'packDigest') || snap.packDigest !== expectedPackDigest) {
    throw new Error(
      `Receipt pack digest mismatch: expected ${expectedPackDigest}, got ${snap.packDigest}.`
    );
  }
  if (
    own(snap, 'manifestDigest') &&
    snap.manifestDigest !== undefined &&
    snap.manifestDigest !== pack.meta.manifestDigest
  ) {
    throw new Error('Receipt manifest digest mismatch.');
  }
  if (!own(snap, 'hits') || !Array.isArray(snap.hits)) {
    throw new Error('Receipt hits must be an array.');
  }
  for (let i = 0; i < snap.hits.length; i += 1) {
    if (!own(snap.hits, i)) {
      throw new Error('Receipt hits must not be sparse.');
    }
    const hit = snap.hits[i];
    if (!isPlainRecord(hit)) {
      throw new Error('Receipt hit must be an object.');
    }
    if (
      !own(hit, 'blockId') ||
      !isNonNegativeSafeInt(hit.blockId) ||
      hit.blockId >= pack.blocks.length
    ) {
      throw new Error(
        `Receipt references invalid block ${String(hit.blockId)}.`
      );
    }
    if (
      !own(hit, 'sourceDigest') ||
      hit.sourceDigest !== sourceDigest(pack, hit.blockId)
    ) {
      throw new Error(
        `Receipt source digest mismatch for block ${hit.blockId}.`
      );
    }
    if (!own(hit, 'spans') || !Array.isArray(hit.spans)) {
      throw new Error(
        `Receipt spans must be an array for block ${hit.blockId}.`
      );
    }
    const block = pack.blocks[hit.blockId];
    for (let j = 0; j < hit.spans.length; j += 1) {
      if (!own(hit.spans, j)) {
        throw new Error(
          `Receipt evidence span mismatch for block ${hit.blockId}.`
        );
      }
      const span = hit.spans[j];
      if (
        !isPlainRecord(span) ||
        !own(span, 'start') ||
        !own(span, 'end') ||
        !own(span, 'text') ||
        !isNonNegativeSafeInt(span.start) ||
        !isNonNegativeSafeInt(span.end) ||
        span.end < span.start ||
        span.end > block.length ||
        typeof span.text !== 'string' ||
        span.text !== block.slice(span.start, span.end)
      ) {
        throw new Error(
          `Receipt evidence span mismatch for block ${hit.blockId}.`
        );
      }
    }
  }
  const partial: Record<string, unknown> = {};
  for (const key of Object.keys(snapObj)) {
    if (key === 'replayHash' || key === 'verified') continue;
    defineOwnData(partial, key, snapObj[key]);
  }
  const expected = `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(partial)))}`;
  if (!own(snap, 'replayHash') || snap.replayHash !== expected) {
    throw new Error('Receipt replay hash mismatch.');
  }
}

function own(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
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
  const lower = text.toLowerCase();
  const needle = terms[0] ?? '';
  const start = needle ? lower.indexOf(needle) : -1;
  const safeStart = start >= 0 ? start : 0;
  const end =
    start >= 0 ? Math.min(text.length, safeStart + needle.length) : text.length;
  return {
    blockId,
    source: pack.docIds?.[blockId] ?? undefined,
    start: safeStart,
    end,
    text: text.slice(safeStart, end),
  };
}
