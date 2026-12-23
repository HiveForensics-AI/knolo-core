import { digest } from '../experimental/kar/canonicalize.js';
import {
  isKnowledgeImageV5,
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from '../knowledge_image_v5.js';
import { queryKnowledgeImageV5 } from '../knowledge_query_v5.js';
import { mountPackFromBuffer, type Pack } from '../pack.runtime.js';
import { packDigest, queryWithReceipt } from '../receipt.js';
import { normalize } from '../tokenize.js';
import { sha256Hex } from '../utils/sha256.js';
import { getTextDecoder, getTextEncoder } from '../utils/utf8.js';
import { CortexError } from './errors.js';
import { CORTEX_LIMITS } from './policy.js';
import type {
  CortexImageIdentity,
  CortexPolicyV1,
  CortexQueryReceiptV1,
} from './types.js';

export type RetrievedHit = {
  id: string;
  score: number;
  source?: string;
  excerpt: string;
  sourceDigest: string;
};

export type CortexRetriever = (input: {
  query: string;
  limit: number;
}) => CortexRetrieverResult | Promise<CortexRetrieverResult>;

export type CortexRetrieverResult = {
  hits: Array<{ id: string; score?: number }>;
};

export type CortexMounted = {
  image: CortexImageIdentity;
  bytes: Uint8Array;
  pack?: Pack;
  v5?: KnowledgeImageV5;
  ids: ReadonlySet<string>;
  byId: ReadonlyMap<string, RetrievedHit>;
};

export function mountCortexImage(
  input: Uint8Array | ArrayBuffer
): CortexMounted {
  try {
    const bytes = copyBytes(input);
    if (isKnowledgeImageV5(bytes)) return mountV5(bytes);
    return mountV4(bytes);
  } catch (error) {
    if (error instanceof CortexError) throw error;
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      error instanceof Error ? error.message : 'Image could not be mounted.',
      'image',
      error
    );
  }
}

export function normalizeCortexQuery(query: string): string {
  if (
    typeof query !== 'string' ||
    query.includes('\u0000') ||
    hasLoneSurrogate(query)
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Retrieval query must be a valid UTF-16 string without NUL bytes.',
      'query'
    );
  }
  return normalize(query).replace(/\s+/gu, ' ').trim();
}

export function roundScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  if (Math.abs(score) >= 1e15) return score;
  const rounded = Math.round(score * 1e6) / 1e6;
  return rounded === 0 ? 0 : rounded;
}

export async function retrieveHits(
  mounted: CortexMounted,
  policy: CortexPolicyV1,
  query: string,
  retriever: CortexRetriever | undefined,
  queryEmbedding?: Float32Array
): Promise<{
  hits: RetrievedHit[];
  receipt: CortexQueryReceiptV1;
  normalizedQuery: string;
}> {
  if (!mounted || typeof mounted !== 'object' || Array.isArray(mounted)) {
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      'Mounted image is invalid.',
      'image'
    );
  }
  if (!isPlainRecord(policy)) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be a plain object.',
      'policy'
    );
  }
  const maxCandidates = Object.prototype.hasOwnProperty.call(
    policy,
    'maxCandidatesPerRound'
  )
    ? policy.maxCandidatesPerRound
    : undefined;
  if (
    typeof maxCandidates !== 'number' ||
    !Number.isInteger(maxCandidates) ||
    Object.is(maxCandidates, -0) ||
    maxCandidates < 1 ||
    maxCandidates > CORTEX_LIMITS.maxCandidatesPerRound
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `maxCandidatesPerRound must be an integer from 1 to ${CORTEX_LIMITS.maxCandidatesPerRound}.`,
      'maxCandidatesPerRound'
    );
  }
  if (retriever !== undefined && typeof retriever !== 'function') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Retriever must be a function.',
      'retriever'
    );
  }
  if (queryEmbedding !== undefined && !isValidQueryEmbedding(queryEmbedding)) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'queryEmbedding must be a non-detached Float32Array of finite numbers.',
      'queryEmbedding'
    );
  }
  const normalizedQuery = normalizeCortexQuery(query);
  if (!normalizedQuery) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Retrieval query is empty.',
      'query'
    );
  }
  if (retriever)
    return retrieveHost(mounted, policy, query, normalizedQuery, retriever);
  if (mounted.v5) return retrieveV5(mounted.v5, policy, query, normalizedQuery);
  if (!mounted.pack)
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      'No pack is mounted.',
      'image'
    );
  return retrieveV4(
    mounted.pack,
    policy,
    query,
    normalizedQuery,
    queryEmbedding
  );
}

function mountV4(bytes: Uint8Array): CortexMounted {
  const pack = mountPackFromBuffer(asArrayBuffer(bytes));
  const byId = new Map<string, RetrievedHit>();
  for (let blockId = 0; blockId < pack.blocks.length; blockId++) {
    const hit = hitFromBlock(pack, blockId, 0);
    byId.set(hit.id, hit);
  }
  return {
    image: { kind: 'v4-pack', stateRoot: packDigest(pack) },
    bytes,
    pack,
    ids: new Set(byId.keys()),
    byId,
  };
}

function mountV5(bytes: Uint8Array): CortexMounted {
  const image = mountKnowledgeImageV5(bytes);
  const byId = new Map<string, RetrievedHit>();
  for (const object of image.objects)
    byId.set(object.id, hitFromObject(object, 0));
  return {
    image: {
      kind: 'v5-image',
      stateRoot: image.stateRoot,
      commitDigest: image.commitDigest,
    },
    bytes,
    v5: image,
    ids: new Set(byId.keys()),
    byId,
  };
}

function retrieveV4(
  pack: Pack,
  policy: CortexPolicyV1,
  query: string,
  normalizedQuery: string,
  queryEmbedding?: Float32Array
): {
  hits: RetrievedHit[];
  receipt: CortexQueryReceiptV1;
  normalizedQuery: string;
} {
  if (policy.allowSemanticRerank && queryEmbedding && !pack.semantic) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Semantic rerank needs vectors already stored on the pack.',
      'queryEmbedding'
    );
  }
  const semantic =
    policy.allowSemanticRerank && queryEmbedding
      ? {
          enabled: true as const,
          force: true,
          queryEmbedding,
          topN: policy.maxCandidatesPerRound,
        }
      : { enabled: false as const };
  const result = queryWithReceipt(pack, query, {
    topK: policy.maxCandidatesPerRound,
    queryExpansion: { enabled: false },
    semantic,
  });
  const hits = result.hits
    .slice(0, policy.maxCandidatesPerRound)
    .map((hit) => hitFromBlock(pack, hit.blockId, hit.score));
  const receiptHit = result.receipt;
  return {
    hits,
    normalizedQuery,
    receipt: {
      kind: 'v4-receipt',
      replayHash: receiptHit.replayHash,
      packDigest: receiptHit.packDigest,
      normalizedQuery,
    },
  };
}

function retrieveV5(
  image: KnowledgeImageV5,
  policy: CortexPolicyV1,
  query: string,
  normalizedQuery: string
): {
  hits: RetrievedHit[];
  receipt: CortexQueryReceiptV1;
  normalizedQuery: string;
} {
  const limit = Math.min(policy.maxCandidatesPerRound, 1000);
  const result = queryKnowledgeImageV5(
    image,
    `FROM chunk SEARCH "${escapeEql(query)}" LIMIT ${limit}`
  );
  const hits = result.hits.map((hit, index) => {
    const object = image.objects.find((item) => item.id === hit.objectId);
    if (!object)
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        `V5 hit ${hit.objectId} is not in the image.`,
        hit.objectId
      );
    return hitFromObject(object, result.hits.length - index);
  });
  return {
    hits,
    normalizedQuery,
    receipt: {
      kind: 'v5-result',
      planRoot: result.planRoot,
      resultRoot: result.resultRoot,
      stateRoot: result.stateRoot,
      normalizedQuery,
    },
  };
}

async function retrieveHost(
  mounted: CortexMounted,
  policy: CortexPolicyV1,
  query: string,
  normalizedQuery: string,
  retriever: CortexRetriever
): Promise<{
  hits: RetrievedHit[];
  receipt: CortexQueryReceiptV1;
  normalizedQuery: string;
}> {
  const returned = await retriever({
    query,
    limit: policy.maxCandidatesPerRound,
  });
  if (
    !returned ||
    typeof returned !== 'object' ||
    Array.isArray(returned) ||
    !Object.prototype.hasOwnProperty.call(returned, 'hits') ||
    !Array.isArray(returned.hits)
  ) {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever did not return hits.',
      'retriever'
    );
  }
  const hits: RetrievedHit[] = [];
  const seen = new Set<string>();
  for (const hit of returned.hits) {
    if (hits.length >= policy.maxCandidatesPerRound) break;
    if (
      !hit ||
      typeof hit !== 'object' ||
      Array.isArray(hit) ||
      !Object.prototype.hasOwnProperty.call(hit, 'id') ||
      typeof hit.id !== 'string' ||
      seen.has(hit.id)
    )
      continue;
    const known = mounted.byId.get(hit.id);
    if (!known)
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        `Retriever id ${hit.id} is not in the image.`,
        hit.id
      );
    seen.add(hit.id);
    const rawScore =
      Object.prototype.hasOwnProperty.call(hit, 'score') &&
      typeof hit.score === 'number'
        ? hit.score
        : 0;
    hits.push({ ...known, score: roundScore(rawScore) });
  }
  const retrieverRoot = digest({
    ids: hits.map((hit) => hit.id),
    normalizedQuery,
    scores: hits.map((hit) => hit.score),
  });
  return {
    hits,
    normalizedQuery,
    receipt: { kind: 'host-retriever', retrieverRoot, normalizedQuery },
  };
}

function hitFromBlock(
  pack: Pack,
  blockId: number,
  score: number
): RetrievedHit {
  const text = pack.blocks[blockId] ?? '';
  const source = pack.docIds?.[blockId];
  const hit: RetrievedHit = {
    id: `block:${blockId}`,
    score: roundScore(score),
    excerpt: truncateExcerpt(text, CORTEX_LIMITS.excerptChars),
    sourceDigest: `sha256-${sha256Hex(getTextEncoder().encode(`${source ?? ''}\n${text}`))}`,
  };
  if (source) hit.source = source;
  return hit;
}

function hitFromObject(object: KnowledgeObjectV1, score: number): RetrievedHit {
  const text = getTextDecoder().decode(object.bytes);
  const source =
    object.meta &&
    Object.prototype.hasOwnProperty.call(object.meta, 'source') &&
    typeof object.meta.source === 'string'
      ? object.meta.source
      : undefined;
  const hit: RetrievedHit = {
    id: object.id,
    score: roundScore(score),
    excerpt: truncateExcerpt(text, CORTEX_LIMITS.excerptChars),
    sourceDigest: `sha256-${sha256Hex(object.bytes)}`,
  };
  if (source) hit.source = source;
  return hit;
}

function truncateExcerpt(text: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  if (text.length <= maxChars) return text;
  const before = text.charCodeAt(maxChars - 1);
  const after = text.charCodeAt(maxChars);
  const splitsPair =
    before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? maxChars - 1 : maxChars);
}

function escapeEql(query: string): string {
  return query.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"');
}

function copyBytes(input: Uint8Array | ArrayBuffer): Uint8Array {
  if (!input || typeof input !== 'object') {
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      'Image must be a Uint8Array or ArrayBuffer.',
      'image'
    );
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, input, []);
      if (typeof byteLength === 'number') {
        if (isDetachedArrayBuffer(input as ArrayBuffer)) {
          throw new CortexError(
            'CORTEX_IMAGE_INVALID',
            'Image ArrayBuffer is detached.',
            'image'
          );
        }
        return new Uint8Array(new Uint8Array(input as ArrayBuffer));
      }
    } catch (error) {
      if (error instanceof CortexError) throw error;
    }
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH
  ) {
    try {
      if (
        REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, input, []) === 'Uint8Array'
      ) {
        const buffer = REFLECT_APPLY(
          TYPED_ARRAY_BUFFER,
          input,
          []
        ) as ArrayBufferLike;
        const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, input, []);
        const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, input, []);
        if (
          typeof byteOffset !== 'number' ||
          typeof byteLength !== 'number' ||
          byteOffset < 0 ||
          byteLength < 0
        ) {
          throw new CortexError(
            'CORTEX_IMAGE_INVALID',
            'Image Uint8Array view is invalid.',
            'image'
          );
        }
        if (ARRAY_BUFFER_BYTE_LENGTH) {
          try {
            const backingLen = REFLECT_APPLY(
              ARRAY_BUFFER_BYTE_LENGTH,
              buffer,
              []
            );
            if (
              isDetachedArrayBuffer(buffer as ArrayBuffer) ||
              byteOffset + byteLength > backingLen
            ) {
              throw new CortexError(
                'CORTEX_IMAGE_INVALID',
                'Image Uint8Array buffer is detached.',
                'image'
              );
            }
          } catch (error) {
            if (error instanceof CortexError) throw error;
            if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
              const sharedLen = REFLECT_APPLY(
                SHARED_ARRAY_BUFFER_BYTE_LENGTH,
                buffer,
                []
              );
              if (byteOffset + byteLength > sharedLen) {
                throw new CortexError(
                  'CORTEX_IMAGE_INVALID',
                  'Image SharedArrayBuffer view is out of bounds.',
                  'image'
                );
              }
            } else {
              throw new CortexError(
                'CORTEX_IMAGE_INVALID',
                'Image backing buffer is invalid.',
                'image'
              );
            }
          }
        }
        return new Uint8Array(new Uint8Array(buffer, byteOffset, byteLength));
      }
    } catch (error) {
      if (error instanceof CortexError) throw error;
    }
  }
  throw new CortexError(
    'CORTEX_IMAGE_INVALID',
    'Image must be a Uint8Array or ArrayBuffer.',
    'image'
  );
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes);
  return copy.buffer;
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (!ARRAY_BUFFER_BYTE_LENGTH) return false;
  try {
    const byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
    if ((buffer as { detached?: unknown }).detached === true) return true;
    if (byteLength === 0) {
      try {
        new Uint8Array(buffer);
      } catch {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function isValidQueryEmbedding(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return false;
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, raw, []) !== 'Float32Array')
      return false;
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      raw,
      []
    ) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, raw, []);
    const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, raw, []);
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      byteOffset < 0 ||
      byteLength < 0 ||
      byteLength % 4 !== 0
    ) {
      return false;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        const backingLen = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
        if (
          isDetachedArrayBuffer(buffer as ArrayBuffer) ||
          byteOffset + byteLength > backingLen
        ) {
          return false;
        }
      } catch {
        if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
          const sharedLen = REFLECT_APPLY(
            SHARED_ARRAY_BUFFER_BYTE_LENGTH,
            buffer,
            []
          );
          if (byteOffset + byteLength > sharedLen) return false;
        } else {
          return false;
        }
      }
    }
    const view = new Float32Array(buffer, byteOffset, byteLength / 4);
    for (let i = 0; i < view.length; i += 1) {
      if (!Number.isFinite(view[i])) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}
