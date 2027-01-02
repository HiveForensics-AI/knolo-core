import { digest } from '../experimental/kar/canonicalize.js';
import {
  isKnowledgeImageV5,
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
  type KnowledgeObjectV1,
} from '../knowledge_image_v5.js';
import { queryKnowledgeImageV5 } from '../knowledge_query_v5.js';
import { mountPackFromBuffer, type Pack } from '../pack.runtime.js';
import { packDigest, queryWithReceipt, type QueryReceipt } from '../receipt.js';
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

export type CortexRetrieval = {
  hits: RetrievedHit[];
  receipt: CortexQueryReceiptV1;
  normalizedQuery: string;
  /** Full V4 receipt behind `receipt.replayHash`. Verification reads it for older traces. */
  v4Receipt?: QueryReceipt;
};

export type CortexMounted = {
  image: CortexImageIdentity;
  bytes: Uint8Array;
  pack?: Pack;
  v5?: KnowledgeImageV5;
  ids: ReadonlySet<string>;
  byId: ReadonlyMap<string, RetrievedHit>;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const NON_EXOTIC_CACHE = new WeakSet<object>();
const REGISTRY_TOKEN: object = {};
const NOOP = (): void => {};

const NODE_UTIL_TYPES:
  Record<string, ((value: unknown) => boolean) | undefined> | undefined =
  (() => {
    try {
      const proc = (
        globalThis as {
          process?: { getBuiltinModule?: (id: string) => unknown };
        }
      ).process;
      if (typeof proc?.getBuiltinModule === 'function') {
        const mod = proc.getBuiltinModule('node:util') as
          | {
              types?: Record<string, ((value: unknown) => boolean) | undefined>;
            }
          | undefined;
        return mod?.types;
      }
    } catch {
      /* non-Node or Node < 20.16 without getBuiltinModule */
    }
    return undefined;
  })();

const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO?.copyWithin as
  ((target: number, start: number, end?: number) => unknown) | undefined;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const BOOL_VALUE_OF = Boolean.prototype.valueOf;
const NUM_VALUE_OF = Number.prototype.valueOf;
const STR_VALUE_OF = String.prototype.valueOf;
const SYM_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const DOM_EXCEPTION_NAME_GET =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL_GET =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const EVENT_TYPE_GET =
  typeof Event === 'function'
    ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
    : undefined;
const READABLE_STREAM_LOCKED_GET =
  typeof ReadableStream === 'function'
    ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
    : undefined;
const WRITABLE_STREAM_LOCKED_GET =
  typeof WritableStream === 'function'
    ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
    : undefined;
const TRANSFORM_STREAM_READABLE_GET =
  typeof TransformStream === 'function'
    ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
        ?.get
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;

const ARRAY_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const REGEXP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF('a'.matchAll(/a/g))?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const MAP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]())?.next as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF((function* () {})())?.return as
      ((...args: unknown[]) => unknown) | undefined;
  } catch {
    return undefined;
  }
})();

const INTL_BRAND_PROBES: ReadonlyArray<() => unknown> = (() => {
  const probes: Array<() => unknown> = [];
  if (typeof Intl !== 'object' || Intl === null) return Object.freeze(probes);
  const intlObj = Intl as unknown as Record<
    string,
    { prototype?: Record<string, unknown> } | undefined
  >;
  for (const name of [
    'DateTimeFormat',
    'NumberFormat',
    'Collator',
    'PluralRules',
    'RelativeTimeFormat',
    'ListFormat',
    'Segmenter',
    'DisplayNames',
  ]) {
    const fn = intlObj[name]?.prototype?.resolvedOptions;
    if (typeof fn === 'function') probes.push(fn as () => unknown);
  }
  const localeProto = intlObj.Locale?.prototype;
  if (localeProto) {
    const baseNameGet = Object.getOwnPropertyDescriptor(
      localeProto,
      'baseName'
    )?.get;
    if (typeof baseNameGet === 'function') probes.push(baseNameGet);
  }
  return Object.freeze(probes);
})();

const PRIVATE_BRAND_SYMBOLS: ReadonlyArray<symbol> = (() => {
  const syms = new Set<symbol>();
  const makers: Array<() => unknown> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : null,
    () => (typeof Response === 'function' ? new Response() : null),
  ];
  for (const make of makers) {
    try {
      const sample = make();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined) syms.add(sym);
      }
    } catch {
      /* unavailable in runtime */
    }
  }
  return Object.freeze([...syms]);
})();

const HEADERS_BRAND_GETTERS: ReadonlyArray<() => unknown> = (() => {
  const getters: Array<() => unknown> = [];
  if (typeof Headers !== 'function') return Object.freeze(getters);
  try {
    const stripped = Object.setPrototypeOf(new Headers(), null);
    const plain = {};
    const nullObj = Object.create(null);
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const desc = Object.getOwnPropertyDescriptor(Headers.prototype, sym);
      if (typeof desc?.get !== 'function') continue;
      let okStripped = false;
      try {
        desc.get.call(stripped);
        okStripped = true;
      } catch {
        /* ignore */
      }
      if (!okStripped) continue;
      let throwsPlain = false;
      try {
        desc.get.call(plain);
      } catch {
        throwsPlain = true;
      }
      let throwsNull = false;
      try {
        desc.get.call(nullObj);
      } catch {
        throwsNull = true;
      }
      if (throwsPlain && throwsNull) getters.push(desc.get);
    }
  } catch {
    /* ignore */
  }
  return Object.freeze(getters);
})();

const UTIL_TYPE_CHECKS: ReadonlyArray<(value: unknown) => boolean> =
  Object.freeze(
    [
      'isNativeError',
      'isDate',
      'isRegExp',
      'isMap',
      'isSet',
      'isWeakMap',
      'isWeakSet',
      'isPromise',
      'isAnyArrayBuffer',
      'isArrayBufferView',
      'isArgumentsObject',
      'isBoxedPrimitive',
      'isGeneratorObject',
      'isMapIterator',
      'isSetIterator',
      'isModuleNamespaceObject',
      'isExternal',
      'isCryptoKey',
      'isKeyObject',
    ]
      .map((name) => NODE_UTIL_TYPES?.[name])
      .filter(
        (fn): fn is (value: unknown) => boolean => typeof fn === 'function'
      )
  );

const FALLBACK_CALL_PROBES: ReadonlyArray<(...args: unknown[]) => unknown> =
  Object.freeze(
    [
      DATE_VALUE_OF,
      REGEXP_SOURCE_GET,
      MAP_SIZE_GET,
      SET_SIZE_GET,
      ARRAY_BUFFER_BYTE_LENGTH_GET,
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET,
      DATA_VIEW_BYTE_LENGTH_GET,
      BOOL_VALUE_OF,
      NUM_VALUE_OF,
      STR_VALUE_OF,
      SYM_VALUE_OF,
      BIGINT_VALUE_OF,
      WEAK_REF_DEREF,
      URL_HREF_GET,
      URL_SEARCH_PARAMS_TO_STRING,
      DOM_EXCEPTION_NAME_GET,
      ABORT_CONTROLLER_SIGNAL_GET,
      ABORT_SIGNAL_ABORTED_GET,
      EVENT_TYPE_GET,
      READABLE_STREAM_LOCKED_GET,
      WRITABLE_STREAM_LOCKED_GET,
      TRANSFORM_STREAM_READABLE_GET,
      BLOB_SIZE_GET,
      TEXT_ENCODER_ENCODING_GET,
      TEXT_DECODER_ENCODING_GET,
      ARRAY_ITER_NEXT,
      STRING_ITER_NEXT,
      REGEXP_ITER_NEXT,
      MAP_ITER_NEXT,
      SET_ITER_NEXT,
      GENERATOR_RETURN,
      ...INTL_BRAND_PROBES,
      ...HEADERS_BRAND_GETTERS,
    ].filter(
      (fn): fn is (...args: unknown[]) => unknown => typeof fn === 'function'
    )
  );

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canAdjust =
    desc !== undefined &&
    HAS_OWN.call(desc, 'value') &&
    HAS_OWN.call(desc, 'writable') &&
    desc.writable === true;
  const previous = canAdjust ? (desc.value as number) : undefined;
  if (canAdjust) {
    (Error as { stackTraceLimit: number }).stackTraceLimit = 0;
  }
  try {
    return fn();
  } finally {
    if (canAdjust && previous !== undefined) {
      (Error as { stackTraceLimit: number }).stackTraceLimit = previous;
    }
  }
}

function hasExoticBrand(value: object): boolean {
  for (let i = 0; i < UTIL_TYPE_CHECKS.length; i += 1) {
    try {
      if (UTIL_TYPE_CHECKS[i]!(value)) return true;
    } catch {
      return true;
    }
  }
  for (let i = 0; i < PRIVATE_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (HAS_OWN.call(value, PRIVATE_BRAND_SYMBOLS[i]!)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (
      value instanceof Array ||
      value instanceof Error ||
      value instanceof Date ||
      value instanceof RegExp ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof Promise ||
      ArrayBuffer.isView(value)
    ) {
      return true;
    }
    if (
      TYPED_ARRAY_TAG_GET !== undefined &&
      REFLECT_APPLY(TYPED_ARRAY_TAG_GET, value, []) !== undefined
    ) {
      return true;
    }
  } catch {
    return true;
  }
  return withSuppressedStackTrace(() => {
    for (let i = 0; i < FALLBACK_CALL_PROBES.length; i += 1) {
      try {
        REFLECT_APPLY(FALLBACK_CALL_PROBES[i]!, value, []);
        return true;
      } catch {
        /* not this brand */
      }
    }
    try {
      REFLECT_APPLY(WEAK_MAP_HAS, value, [REGISTRY_TOKEN]);
      return true;
    } catch {
      /* not WeakMap */
    }
    try {
      REFLECT_APPLY(WEAK_SET_HAS, value, [REGISTRY_TOKEN]);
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
    if (FINAL_REG_UNREGISTER !== undefined) {
      try {
        REFLECT_APPLY(FINAL_REG_UNREGISTER, value, [REGISTRY_TOKEN]);
        return true;
      } catch {
        /* not FinalizationRegistry */
      }
    }
    return false;
  });
}

function canCacheNonExotic(value: object): boolean {
  if (NODE_UTIL_TYPES === undefined) return false;
  const isProxy = NODE_UTIL_TYPES.isProxy;
  if (typeof isProxy !== 'function') return false;
  try {
    return !isProxy(value);
  } catch {
    return false;
  }
}

function isNonExoticObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return false;
    }
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  const cacheable = canCacheNonExotic(value);
  if (cacheable && NON_EXOTIC_CACHE.has(value)) return true;
  if (hasExoticBrand(value)) return false;
  if (cacheable) NON_EXOTIC_CACHE.add(value);
  return true;
}

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

function readOwnProperty(target: object, key: PropertyKey): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    return { ok: false };
  }
  if (!desc) return { ok: true, present: false, value: undefined };
  if (REFLECT_APPLY(HAS_OWN, desc, ['value'])) {
    return { ok: true, present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return {
        ok: true,
        present: true,
        value: REFLECT_APPLY(desc.get, target, []),
      };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, present: true, value: undefined };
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

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotQueryEmbedding(raw: unknown): Float32Array | null {
  if (!raw || typeof raw !== 'object') return null;
  if (
    !TYPED_ARRAY_TAG_GET ||
    !TYPED_ARRAY_BUFFER_GET ||
    !TYPED_ARRAY_BYTE_OFFSET_GET ||
    !TYPED_ARRAY_BYTE_LENGTH_GET
  ) {
    return null;
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TAG_GET, raw, []) !== 'Float32Array') {
      return null;
    }
    if (TYPED_ARRAY_COPY_WITHIN !== undefined) {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, raw, [0, 0, 0]);
    }
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER_GET,
      raw,
      []
    ) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET_GET,
      raw,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH_GET,
      raw,
      []
    ) as number;
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      !Number.isSafeInteger(byteOffset) ||
      !Number.isSafeInteger(byteLength) ||
      byteOffset < 0 ||
      byteLength < 0 ||
      Object.is(byteOffset, -0) ||
      Object.is(byteLength, -0) ||
      byteLength % 4 !== 0
    ) {
      return null;
    }
    if (ARRAY_BUFFER_BYTE_LENGTH_GET) {
      try {
        const backingLen = REFLECT_APPLY(
          ARRAY_BUFFER_BYTE_LENGTH_GET,
          buffer,
          []
        ) as number;
        if (
          isDetachedArrayBuffer(buffer as ArrayBuffer) ||
          byteOffset + byteLength > backingLen
        ) {
          return null;
        }
      } catch {
        if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET) {
          const sharedLen = REFLECT_APPLY(
            SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET,
            buffer,
            []
          ) as number;
          if (byteOffset + byteLength > sharedLen) return null;
        } else {
          return null;
        }
      }
    }
    const view = new Float32Array(buffer, byteOffset, byteLength / 4);
    const copied = new Float32Array(view.length);
    for (let i = 0; i < view.length; i += 1) {
      const v = view[i]!;
      if (!Number.isFinite(v)) return null;
      copied[i] = v;
    }
    return copied;
  } catch {
    return null;
  }
}

function isCortexError(value: unknown): value is CortexError {
  try {
    return value instanceof CortexError;
  } catch {
    return false;
  }
}

function safeErrorMessage(error: unknown, fallback: string): string {
  try {
    if (
      error instanceof Error &&
      typeof error.message === 'string' &&
      error.message.length > 0
    ) {
      return error.message;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function mountCortexImage(
  input: Uint8Array | ArrayBuffer
): CortexMounted {
  try {
    const bytes = copyBytes(input);
    if (isKnowledgeImageV5(bytes)) return mountV5(bytes);
    return mountV4(bytes);
  } catch (error) {
    if (isCortexError(error)) throw error;
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      safeErrorMessage(error, 'Image could not be mounted.'),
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
): Promise<CortexRetrieval> {
  if (!isNonExoticObject(mounted)) {
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      'Mounted image is invalid.',
      'image'
    );
  }
  if (!isNonExoticObject(policy)) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be a plain object.',
      'policy'
    );
  }
  const maxCandidatesRead = readOwnProperty(policy, 'maxCandidatesPerRound');
  if (!maxCandidatesRead.ok) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'maxCandidatesPerRound could not be read.',
      'maxCandidatesPerRound'
    );
  }
  const maxCandidates = maxCandidatesRead.present
    ? maxCandidatesRead.value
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
  let safeEmbedding: Float32Array | undefined;
  if (queryEmbedding !== undefined) {
    const copied = snapshotQueryEmbedding(queryEmbedding);
    if (!copied) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        'queryEmbedding must be a non-detached Float32Array of finite numbers.',
        'queryEmbedding'
      );
    }
    safeEmbedding = copied;
  }
  const normalizedQuery = normalizeCortexQuery(query);
  if (!normalizedQuery) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Retrieval query is empty.',
      'query'
    );
  }
  if (retriever) {
    return retrieveHost(
      mounted,
      maxCandidates,
      query,
      normalizedQuery,
      retriever
    );
  }
  const v5Read = readOwnProperty(mounted, 'v5');
  if (!v5Read.ok) {
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      'Mounted image is invalid.',
      'image'
    );
  }
  if (v5Read.present && v5Read.value !== undefined) {
    return retrieveV5(
      v5Read.value as KnowledgeImageV5,
      maxCandidates,
      query,
      normalizedQuery
    );
  }
  const packRead = readOwnProperty(mounted, 'pack');
  if (!packRead.ok || !packRead.present || !packRead.value) {
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      'No pack is mounted.',
      'image'
    );
  }
  return retrieveV4(
    packRead.value as Pack,
    policy,
    maxCandidates,
    query,
    normalizedQuery,
    safeEmbedding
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
  maxCandidates: number,
  query: string,
  normalizedQuery: string,
  queryEmbedding?: Float32Array
): CortexRetrieval {
  const allowSemanticRead = readOwnProperty(policy, 'allowSemanticRerank');
  if (!allowSemanticRead.ok) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'allowSemanticRerank could not be read.',
      'allowSemanticRerank'
    );
  }
  const rawAllowSemantic = allowSemanticRead.present
    ? allowSemanticRead.value
    : undefined;
  if (rawAllowSemantic !== undefined && typeof rawAllowSemantic !== 'boolean') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'allowSemanticRerank must be a boolean.',
      'allowSemanticRerank'
    );
  }
  const allowSemanticRerank = rawAllowSemantic === true;
  if (allowSemanticRerank && queryEmbedding && !pack.semantic) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Semantic rerank needs vectors already stored on the pack.',
      'queryEmbedding'
    );
  }
  const semantic =
    allowSemanticRerank && queryEmbedding
      ? {
          enabled: true as const,
          force: true,
          queryEmbedding,
          topN: maxCandidates,
        }
      : { enabled: false as const };
  const result = queryWithReceipt(pack, query, {
    topK: maxCandidates,
    queryExpansion: { enabled: false },
    semantic,
  });
  const hits = result.hits
    .slice(0, maxCandidates)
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
    v4Receipt: receiptHit,
  };
}

function retrieveV5(
  image: KnowledgeImageV5,
  maxCandidates: number,
  query: string,
  normalizedQuery: string
): CortexRetrieval {
  const limit = Math.min(maxCandidates, 1000);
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
  maxCandidates: number,
  query: string,
  normalizedQuery: string,
  retriever: CortexRetriever
): Promise<{
  hits: RetrievedHit[];
  receipt: CortexQueryReceiptV1;
  normalizedQuery: string;
}> {
  const returned = await REFLECT_APPLY(retriever, undefined, [
    { query, limit: maxCandidates },
  ]);
  if (!isNonExoticObject(returned)) {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever did not return hits.',
      'retriever'
    );
  }
  const byIdRead = readOwnProperty(mounted, 'byId');
  if (
    !byIdRead.ok ||
    !byIdRead.present ||
    !byIdRead.value ||
    typeof byIdRead.value !== 'object' ||
    typeof (byIdRead.value as ReadonlyMap<string, RetrievedHit>).get !==
      'function'
  ) {
    throw new CortexError(
      'CORTEX_IMAGE_INVALID',
      'Mounted image is invalid.',
      'image'
    );
  }
  const mountedById = byIdRead.value as ReadonlyMap<string, RetrievedHit>;
  const hitsRead = readOwnProperty(returned, 'hits');
  if (!hitsRead.ok || !hitsRead.present) {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever did not return hits.',
      'retriever'
    );
  }
  const rawHits = hitsRead.value;
  let hitsIsArr = false;
  try {
    hitsIsArr = ARRAY_IS_ARRAY(rawHits);
  } catch {
    hitsIsArr = false;
  }
  if (!hitsIsArr) {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever did not return hits.',
      'retriever'
    );
  }
  const rawHitList = rawHits as unknown[];
  let rawLen: unknown;
  try {
    rawLen = rawHitList.length;
  } catch {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever hits length is unreadable.',
      'retriever'
    );
  }
  if (
    typeof rawLen !== 'number' ||
    !Number.isSafeInteger(rawLen) ||
    rawLen < 0 ||
    Object.is(rawLen, -0)
  ) {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever hits length is invalid.',
      'retriever'
    );
  }
  const snapHits: unknown[] = [];
  for (let i = 0; i < rawLen; i += 1) {
    const entryRead = readOwnProperty(rawHitList, String(i));
    if (!entryRead.ok) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'Host retriever returned unreadable hits array.',
        'retriever'
      );
    }
    if (!entryRead.present) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'Host retriever returned a sparse hits array.',
        'retriever'
      );
    }
    snapHits.push(entryRead.value);
  }
  let endLen: unknown;
  try {
    endLen = rawHitList.length;
  } catch {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever hits array mutated during inspection.',
      'retriever'
    );
  }
  if (!Object.is(endLen, rawLen)) {
    throw new CortexError(
      'CORTEX_EVIDENCE_UNBOUND',
      'Host retriever hits array mutated during inspection.',
      'retriever'
    );
  }
  const hits: RetrievedHit[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < snapHits.length; i += 1) {
    if (hits.length >= maxCandidates) break;
    const hit = snapHits[i];
    if (!isNonExoticObject(hit)) continue;
    const idRead = readOwnProperty(hit, 'id');
    if (!idRead.ok) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'Host retriever hit id could not be read.',
        'retriever'
      );
    }
    const hitId = idRead.present ? idRead.value : undefined;
    if (typeof hitId !== 'string' || seen.has(hitId)) continue;
    const known = mountedById.get(hitId);
    if (!known)
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        `Retriever id ${hitId} is not in the image.`,
        hitId
      );
    seen.add(hitId);
    const scoreRead = readOwnProperty(hit, 'score');
    if (!scoreRead.ok) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'Host retriever hit score could not be read.',
        'retriever'
      );
    }
    const scoreProp = scoreRead.present ? scoreRead.value : undefined;
    const rawScore = typeof scoreProp === 'number' ? scoreProp : 0;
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
    HAS_OWN.call(object.meta, 'source') &&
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
  if (ARRAY_BUFFER_BYTE_LENGTH_GET) {
    try {
      const byteLength = REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH_GET, input, []);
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
      if (isCortexError(error)) throw error;
    }
  }
  if (
    TYPED_ARRAY_TAG_GET &&
    TYPED_ARRAY_BUFFER_GET &&
    TYPED_ARRAY_BYTE_OFFSET_GET &&
    TYPED_ARRAY_BYTE_LENGTH_GET
  ) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG_GET, input, []) === 'Uint8Array') {
        if (TYPED_ARRAY_COPY_WITHIN !== undefined) {
          REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, input, [0, 0, 0]);
        }
        const buffer = REFLECT_APPLY(
          TYPED_ARRAY_BUFFER_GET,
          input,
          []
        ) as ArrayBufferLike;
        const byteOffset = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_OFFSET_GET,
          input,
          []
        ) as number;
        const byteLength = REFLECT_APPLY(
          TYPED_ARRAY_BYTE_LENGTH_GET,
          input,
          []
        ) as number;
        if (
          typeof byteOffset !== 'number' ||
          typeof byteLength !== 'number' ||
          !Number.isSafeInteger(byteOffset) ||
          !Number.isSafeInteger(byteLength) ||
          byteOffset < 0 ||
          byteLength < 0 ||
          Object.is(byteOffset, -0) ||
          Object.is(byteLength, -0)
        ) {
          throw new CortexError(
            'CORTEX_IMAGE_INVALID',
            'Image Uint8Array view is invalid.',
            'image'
          );
        }
        if (ARRAY_BUFFER_BYTE_LENGTH_GET) {
          try {
            const backingLen = REFLECT_APPLY(
              ARRAY_BUFFER_BYTE_LENGTH_GET,
              buffer,
              []
            ) as number;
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
            if (isCortexError(error)) throw error;
            if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET) {
              const sharedLen = REFLECT_APPLY(
                SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET,
                buffer,
                []
              ) as number;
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
      if (isCortexError(error)) throw error;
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
