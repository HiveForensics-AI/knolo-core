/*
 * indexer.ts
 *
 * Implements a basic inverted index builder. Given an array of blocks, it
 * produces a lexicon mapping each unique term to a term identifier and a
 * flattened postings array. This representation is intentionally naïve to
 * prioritise clarity and portability over maximum compression. The pack
 * builder can later swap this implementation for a more compact format.
 */

import { tokenize } from './tokenize.js';

export type Block = { id: number; text: string; heading?: string };

export type IndexBuildResult = {
  lexicon: Array<[string, number]>;
  postings: Uint32Array;
};

const MAX_UINT32 = 4_294_967_295;
const MAX_BLOCK_ID = 4_294_967_294;
const MAX_TOKEN_POS = 4_294_967_294;
const MAX_BLOCKS = 1_000_000;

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

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isUsableBlockObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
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

function readSafeArrayLength(
  array: object
): { ok: true; value: number } | { ok: false } {
  const read = readOwnProperty(array, 'length');
  if (!read.ok || !read.present) return { ok: false };
  const len = read.value;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0
  ) {
    return { ok: false };
  }
  return { ok: true, value: len };
}

/**
 * Build an inverted index from an array of blocks. The postings list format
 * encodes, for each term, a header containing the termId, followed by
 * sequences of blockId and positions for that term, with zeros as delimiters.
 * The structure looks like:
 *
 *     [termId, blockId+1, pos+1, pos+1, 0, blockId+1, pos+1, 0, 0, termId, ...]
 *
 * Block IDs are stored as bid+1 so that 0 can remain a sentinel delimiter.
 * Positions are also stored as pos+1 for the same reason. Each block section
 * ends with a 0, and each term section ends with a 0. The entire array can be
 * streamed sequentially without needing to know the sizes of individual lists
 * ahead of time.
 */
export function buildIndex(blocks: Block[]): IndexBuildResult {
  if (!isArraySafe(blocks)) {
    throw new TypeError('Blocks must be an array.');
  }
  const lenRead = readSafeArrayLength(blocks);
  if (!lenRead.ok) {
    throw new TypeError('Blocks length must be a non-negative safe integer.');
  }
  const blockCount = lenRead.value;
  if (blockCount > MAX_BLOCKS) {
    throw new RangeError('Blocks length exceeds maximum supported limit.');
  }

  // Map term to termId and interim map of termId -> blockId -> positions
  const term2id = new Map<string, number>();
  const termBlockPositions: Map<number, Map<number, number[]>> = new Map();

  const getTermId = (t: string): number => {
    let id = term2id.get(t);
    if (id === undefined) {
      if (term2id.size >= MAX_UINT32) {
        throw new RangeError('Lexicon size exceeds Uint32 limit.');
      }
      id = term2id.size + 1; // term IDs start at 1
      term2id.set(t, id);
    }
    return id;
  };

  // Build a local term frequency map per block, then populate the global map
  const seenBlockIds = new Set<number>();
  for (let index = 0; index < blockCount; index += 1) {
    const entryRead = readOwnProperty(blocks, String(index));
    if (!entryRead.ok) {
      throw new TypeError('Block entry could not be read.');
    }
    if (!entryRead.present) {
      throw new TypeError('Blocks must be a dense array.');
    }
    const afterEntryLen = readSafeArrayLength(blocks);
    if (!afterEntryLen.ok || !Object.is(afterEntryLen.value, blockCount)) {
      throw new TypeError('Blocks array length changed during indexing.');
    }
    const block = entryRead.value;
    if (!isUsableBlockObject(block)) {
      throw new TypeError('Each block must be an object.');
    }
    const idRead = readOwnProperty(block, 'id');
    const textRead = readOwnProperty(block, 'text');
    if (!idRead.ok || !textRead.ok) {
      throw new TypeError('Block properties could not be read.');
    }
    if (!idRead.present || !textRead.present) {
      throw new TypeError('Each block must have own id and text properties.');
    }
    const afterLen = readSafeArrayLength(blocks);
    if (!afterLen.ok || !Object.is(afterLen.value, blockCount)) {
      throw new TypeError('Blocks array length changed during indexing.');
    }
    // Block IDs are stored as id + 1 in a Uint32Array with 0 as the
    // delimiter, so id must leave room for the +1 without wrapping to 0.
    const blockId: unknown = idRead.value;
    if (
      typeof blockId !== 'number' ||
      !Number.isSafeInteger(blockId) ||
      Object.is(blockId, -0) ||
      blockId < 0 ||
      blockId > MAX_BLOCK_ID
    ) {
      throw new RangeError('Block ID must be a non-negative safe integer.');
    }
    if (seenBlockIds.has(blockId)) {
      throw new RangeError(`Duplicate block ID: ${blockId}.`);
    }
    seenBlockIds.add(blockId);
    const text: unknown = textRead.value;
    if (typeof text !== 'string') {
      throw new TypeError('Block text must be a string.');
    }
    const toks = tokenize(text);
    const perTermPositions = new Map<number, number[]>();
    for (const tk of toks) {
      if (
        !Number.isSafeInteger(tk.pos) ||
        Object.is(tk.pos, -0) ||
        tk.pos < 0 ||
        tk.pos > MAX_TOKEN_POS
      ) {
        throw new RangeError('Token position exceeds Uint32 postings limit.');
      }
      const termId = getTermId(tk.term);
      let positions = perTermPositions.get(termId);
      if (!positions) {
        positions = [];
        perTermPositions.set(termId, positions);
      }
      positions.push(tk.pos);
    }
    // Merge into global structure
    for (const [tid, positions] of perTermPositions) {
      let blockMap = termBlockPositions.get(tid);
      if (!blockMap) {
        blockMap = new Map();
        termBlockPositions.set(tid, blockMap);
      }
      blockMap.set(blockId, positions);
    }
  }
  const finalLen = readSafeArrayLength(blocks);
  if (!finalLen.ok || !Object.is(finalLen.value, blockCount)) {
    throw new TypeError('Blocks array length changed during indexing.');
  }

  // Pre-compute exact postings length so we can fill Uint32Array directly
  // without intermediate array growth or call-stack overflow from spreading
  // large position lists into push().
  let totalLength = 0;
  for (const blockMap of termBlockPositions.values()) {
    totalLength += 2; // termId + end-of-term delimiter
    for (const positions of blockMap.values()) {
      totalLength += positions.length + 2; // (blockId+1) + positions + end-of-block delimiter
    }
  }
  const postings = new Uint32Array(totalLength);
  let offset = 0;
  for (const [tid, blockMap] of termBlockPositions) {
    postings[offset++] = tid;
    for (const [bid, positions] of blockMap) {
      postings[offset++] = bid + 1;
      for (let i = 0; i < positions.length; i++) {
        postings[offset++] = positions[i]! + 1;
      }
      postings[offset++] = 0;
    }
    postings[offset++] = 0; // end of term
  }
  // Convert lexicon to array for serialization
  const lexicon = Array.from(term2id.entries());
  return { lexicon, postings };
}
