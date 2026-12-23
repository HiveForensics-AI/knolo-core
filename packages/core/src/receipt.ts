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
  if (!isPlainObject(options)) {
    throw new Error('Receipt options must be a plain object.');
  }
  const rawPolicy = own(options, 'policy') ? options.policy : undefined;
  let threshold = 0.35;
  let onEmpty: ReceiptDecision = 'abstain';
  if (rawPolicy !== undefined) {
    if (!isPlainObject(rawPolicy)) {
      throw new Error('Receipt policy must be a plain object.');
    }
    const rawMin = own(rawPolicy, 'minAnswerability')
      ? rawPolicy.minAnswerability
      : undefined;
    if (rawMin !== undefined) {
      if (
        typeof rawMin !== 'number' ||
        !Number.isFinite(rawMin) ||
        rawMin < 0 ||
        rawMin > 1
      ) {
        throw new Error(
          'Receipt policy minAnswerability must be a finite number between 0 and 1.'
        );
      }
      threshold = rawMin;
    }
    const rawOnEmpty = own(rawPolicy, 'onEmpty')
      ? rawPolicy.onEmpty
      : undefined;
    if (rawOnEmpty !== undefined) {
      if (!isReceiptDecision(rawOnEmpty)) {
        throw new Error(
          'Receipt policy onEmpty must be answer, clarify, or abstain.'
        );
      }
      onEmpty = rawOnEmpty;
    }
  }
  const queryOptions: QueryOptions = {};
  for (const key of Object.keys(options)) {
    if (key === 'policy') continue;
    Object.defineProperty(queryOptions, key, {
      value: (options as Record<string, unknown>)[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const result = queryWithPlan(pack, query, queryOptions);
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
  if (!isPlainObject(receipt) || !own(receipt, 'version')) {
    throw new Error('Unsupported receipt version.');
  }
  const snap = snapshotReceiptValue(receipt, new Set(), '') as Record<
    string,
    unknown
  >;
  if (snap.version !== 'receipt-v1') {
    throw new Error('Unsupported receipt version.');
  }
  const expectedPackDigest = packDigest(pack);
  if (!own(snap, 'packDigest') || snap.packDigest !== expectedPackDigest) {
    throw new Error(
      `Receipt pack digest mismatch: expected ${expectedPackDigest}, got ${String(snap.packDigest)}.`
    );
  }
  const expectedManifestDigest = pack.meta.manifestDigest;
  if (expectedManifestDigest !== undefined) {
    if (
      !own(snap, 'manifestDigest') ||
      snap.manifestDigest !== expectedManifestDigest
    ) {
      throw new Error('Receipt manifest digest mismatch.');
    }
  } else if (own(snap, 'manifestDigest') && snap.manifestDigest !== undefined) {
    throw new Error('Receipt manifest digest mismatch.');
  }
  if (!own(snap, 'engine') || snap.engine !== 'knolo-core') {
    throw new Error('Receipt engine mismatch.');
  }
  if (!own(snap, 'normalizedQuery') || typeof snap.normalizedQuery !== 'string') {
    throw new Error('Receipt normalizedQuery must be a string.');
  }
  if (!own(snap, 'plan') || !isPlainObject(snap.plan)) {
    throw new Error('Receipt plan must be a plain object.');
  }
  if (
    !own(snap, 'answerability') ||
    typeof snap.answerability !== 'number' ||
    !Number.isFinite(snap.answerability) ||
    Object.is(snap.answerability, -0) ||
    snap.answerability < 0 ||
    snap.answerability > 1
  ) {
    throw new Error('Receipt answerability must be a finite number between 0 and 1.');
  }
  if (!own(snap, 'decision') || !isReceiptDecision(snap.decision)) {
    throw new Error('Receipt decision is invalid.');
  }
  if (
    !own(snap, 'reasons') ||
    !Array.isArray(snap.reasons) ||
    snap.reasons.some((reason) => typeof reason !== 'string')
  ) {
    throw new Error('Receipt reasons must be a string array.');
  }
  if (!own(snap, 'hits') || !Array.isArray(snap.hits)) {
    throw new Error('Receipt hits must be an array.');
  }
  for (let i = 0; i < snap.hits.length; i += 1) {
    if (!own(snap.hits, i)) {
      throw new Error('Receipt hits must not be sparse.');
    }
    const hit = snap.hits[i] as Record<string, unknown>;
    if (!isPlainObject(hit)) {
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
      const span = hit.spans[j] as Record<string, unknown>;
      if (
        !isPlainObject(span) ||
        !own(span, 'blockId') ||
        span.blockId !== hit.blockId ||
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
  for (const key of Object.keys(snap)) {
    if (key === 'replayHash' || key === 'verified') continue;
    Object.defineProperty(partial, key, {
      value: snap[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const expected = `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(partial)))}`;
  if (!own(snap, 'replayHash') || snap.replayHash !== expected) {
    throw new Error('Receipt replay hash mismatch.');
  }
}

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_PROTOTYPES = new Set<object>([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  BigInt.prototype,
  Symbol.prototype,
  ...(typeof SharedArrayBuffer === 'function'
    ? [SharedArrayBuffer.prototype]
    : []),
  ...(typeof WeakRef === 'function' ? [WeakRef.prototype] : []),
  ...(typeof FinalizationRegistry === 'function'
    ? [FinalizationRegistry.prototype]
    : []),
]);

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  ...(WEAK_REF_DEREF ? [[WEAK_REF_DEREF, []] as [Function, unknown[]]] : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? [
        [FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]] as [
          Function,
          unknown[],
        ],
      ]
    : []),
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function own(value: object, key: string | number): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, value, [key]);
}

function hasBuiltinBrand(value: object): boolean {
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    sharedArrayBufferByteLength,
  ]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    if (REFLECT_APPLY(SET_HAS, BUILTIN_PROTOTYPES, [value])) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function isReceiptDecision(value: unknown): value is ReceiptDecision {
  return value === 'answer' || value === 'clarify' || value === 'abstain';
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function snapshotReceiptValue(
  value: unknown,
  seen: Set<object>,
  path: string
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (
    typeof value === 'function' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint'
  ) {
    throw new Error('Receipt contains non-JSON value.');
  }
  if (typeof value !== 'object') {
    throw new Error('Receipt contains non-JSON value.');
  }
  if (seen.has(value)) {
    throw new Error('Receipt contains circular reference.');
  }
  seen.add(value);
  try {
    let isArr: boolean;
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new Error('Receipt contains non-plain object.');
    }
    if (isArr) {
      const arr = value as unknown[];
      const out: unknown[] = new Array(arr.length);
      for (let i = 0; i < arr.length; i += 1) {
        if (!own(arr, i)) {
          if (path === 'hits') {
            throw new Error('Receipt hits must not be sparse.');
          }
          throw new Error('Receipt must not contain sparse arrays.');
        }
        out[i] = snapshotReceiptValue(arr[i], seen, `${path}[${i}]`);
      }
      return out;
    }
    if (!isPlainObject(value)) {
      throw new Error('Receipt contains non-plain object.');
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const childPath = path ? `${path}.${key}` : key;
      const child = snapshotReceiptValue(value[key], seen, childPath);
      Object.defineProperty(out, key, {
        value: child,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function assertAttachedTypedArray(
  value: unknown,
  label: string
): ArrayLike<number> {
  if (!ArrayBuffer.isView(value)) {
    throw new Error(`Invalid pack ${label}: expected typed array.`);
  }
  const buf = value.buffer;
  let isShared = false;
  if (sharedArrayBufferByteLength) {
    try {
      sharedArrayBufferByteLength.call(buf);
      isShared = true;
    } catch {
      isShared = false;
    }
  }
  if (!isShared) {
    try {
      arrayBufferSlice.call(buf, 0, 0);
    } catch {
      throw new Error(`Invalid pack ${label}: detached buffer.`);
    }
  }
  return value as unknown as ArrayLike<number>;
}

export function packDigest(pack: Pack): string {
  let validPack = false;
  try {
    validPack = Boolean(
      pack &&
        typeof pack === 'object' &&
        !ARRAY_IS_ARRAY(pack) &&
        pack.meta &&
        typeof pack.meta === 'object' &&
        !ARRAY_IS_ARRAY(pack.meta) &&
        ARRAY_IS_ARRAY(pack.blocks) &&
        pack.lexicon instanceof Map
    );
  } catch {
    validPack = false;
  }
  if (!validPack) {
    throw new Error('Invalid pack for receipt digest.');
  }
  const postings = assertAttachedTypedArray(pack.postings, 'postings');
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
    postings: Array.from(postings),
    semantic: pack.semantic
      ? {
          ...pack.semantic,
          vecs: Array.from(
            assertAttachedTypedArray(pack.semantic.vecs, 'semantic.vecs')
          ),
          scales: pack.semantic.scales
            ? Array.from(
                assertAttachedTypedArray(pack.semantic.scales, 'semantic.scales')
              )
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
