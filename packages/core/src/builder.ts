/*
 * builder.ts
 *
 * Build `.knolo` packs from input docs. Persists raw source text, headings/docIds/token lengths
 * and stores avgBlockLen in meta for stable query-time normalization.
 */

import { buildIndexWithTokenLens } from './indexer.js';
import type { Block } from './indexer.js';
import { getTextEncoder } from './utils/utf8.js';
import { encodeScaleF16, quantizeEmbeddingInt8L2Norm } from './semantic.js';
import type { AgentDefinitionV1, AgentRegistry } from './agent.js';
import { validateAgentRegistry } from './agent.js';
import { buildClaimGraph } from './graph/build_claim_graph.js';
import type { Pack } from './pack.runtime.js';
import { serializePackV4 } from './pack.v4.js';
import {
  analyzerProfileDigest,
  resolveAnalyzerProfile,
  type AnalyzerProfile,
} from './analyzer.js';

export type BuildInputDoc = {
  id?: string;
  heading?: string;
  namespace?: string;
  text: string;
};
export type BuildPackOptions = {
  /** Defaults to v4. Use 3 only for legacy runtimes such as older ICP canisters. */
  format?: 3 | 4;
  analyzer?: AnalyzerProfile['id'];
  agents?: AgentRegistry | AgentDefinitionV1[];
  semantic?: {
    enabled: boolean;
    modelId: string;
    embeddings: Float32Array[];
    quantization?: { type: 'int8_l2norm'; perVectorScale?: true };
  };
  graph?: {
    enabled?: boolean;
    maxEdgesPerDoc?: number;
  };
};

const MAX_AGENT_SNAPSHOT_DEPTH = 32;
const MAX_AGENT_ARRAY_LEN = 16_384;
const MAX_BUILD_DOCS = 100_000;

const BRAND_REFLECT_APPLY = Reflect.apply;
const BRAND_HAS_OWN = Object.prototype.hasOwnProperty;
const BRAND_GET_PROTO = Object.getPrototypeOf;
const BRAND_OBJ_TO_STRING = Object.prototype.toString;
const BRAND_ARRAY_IS_ARRAY = Array.isArray;
const BRAND_IS_VIEW = ArrayBuffer.isView;
const BRAND_WEAK_PROBE: object = {};
const BRAND_NOOP = (): void => {};

const TYPED_ARRAY_PROTO = BRAND_GET_PROTO(Float32Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as (
  target: number,
  start: number,
  end?: number
) => unknown;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

type NodeUtilTypesSubset = {
  isNativeError?: (v: unknown) => boolean;
  isDate?: (v: unknown) => boolean;
  isRegExp?: (v: unknown) => boolean;
  isMap?: (v: unknown) => boolean;
  isSet?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
  isWeakMap?: (v: unknown) => boolean;
  isWeakSet?: (v: unknown) => boolean;
  isBoxedPrimitive?: (v: unknown) => boolean;
  isAnyArrayBuffer?: (v: unknown) => boolean;
  isArrayBuffer?: (v: unknown) => boolean;
  isArrayBufferView?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => unknown;
        };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypesSubset } | undefined;
      return mod?.types;
    }
  } catch {
    // Browser / React Native / non-Node host
  }
  return undefined;
})();

const BRAND_REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const BRAND_AB_LEN = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const BRAND_SAB_LEN =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BRAND_DV_LEN = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const BRAND_URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const BRAND_EVENT_TARGET_REMOVE =
  typeof EventTarget === 'function'
    ? EventTarget.prototype.removeEventListener
    : undefined;
const BRAND_EVENT_TARGET_SYMBOLS: readonly symbol[] = (() => {
  try {
    return typeof EventTarget === 'function'
      ? Object.getOwnPropertySymbols(new EventTarget())
      : [];
  } catch {
    return [];
  }
})();
const BRAND_ARRAY_ITER_NEXT = BRAND_GET_PROTO([][Symbol.iterator]()).next;
const BRAND_STRING_ITER_NEXT = BRAND_GET_PROTO(''[Symbol.iterator]()).next;
const BRAND_REGEXP_STR_ITER_NEXT = BRAND_GET_PROTO(''.matchAll(/a/g)).next;
const BRAND_MAP_ITER_NEXT = BRAND_GET_PROTO(new Map()[Symbol.iterator]()).next;
const BRAND_SET_ITER_NEXT = BRAND_GET_PROTO(new Set()[Symbol.iterator]()).next;
const BRAND_GEN_RETURN = BRAND_GET_PROTO((function* () {})()).return;

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

function intlMethod(
  ctorName: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function intlGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const BRAND_FALLBACK_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [Date.prototype.getTime, []],
  [BRAND_REGEXP_SOURCE, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [BRAND_WEAK_PROBE]],
  [WeakSet.prototype.has, [BRAND_WEAK_PROBE]],
  [BRAND_AB_LEN, []],
  [BRAND_SAB_LEN, []],
  [BRAND_DV_LEN, []],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [BRAND_MAP_ITER_NEXT, []],
  [BRAND_SET_ITER_NEXT, []],
  [BRAND_GEN_RETURN, []],
];

const BRAND_EXTRA_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [BRAND_ARRAY_ITER_NEXT, []],
  [BRAND_STRING_ITER_NEXT, []],
  [BRAND_REGEXP_STR_ITER_NEXT, []],
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [BRAND_WEAK_PROBE],
  ],
  [BRAND_URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Event', 'type'), []],
  [protoGetter('ReadableStream', 'locked'), []],
  [protoGetter('WritableStream', 'locked'), []],
  [protoGetter('TransformStream', 'readable'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [intlMethod('DateTimeFormat', 'resolvedOptions'), []],
  [intlMethod('NumberFormat', 'resolvedOptions'), []],
  [intlMethod('Collator', 'resolvedOptions'), []],
  [intlMethod('PluralRules', 'resolvedOptions'), []],
  [intlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
  [intlMethod('ListFormat', 'resolvedOptions'), []],
  [intlMethod('Segmenter', 'resolvedOptions'), []],
  [intlMethod('DisplayNames', 'resolvedOptions'), []],
  [intlGetter('Locale', 'baseName'), []],
  [BRAND_EVENT_TARGET_REMOVE, ['__knolo_probe__', BRAND_NOOP]],
];

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function runWithZeroStackTrace<T>(fn: () => T): T {
  let saved: unknown;
  let changed = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (
      desc &&
      BRAND_REFLECT_APPLY(BRAND_HAS_OWN, desc, ['value']) &&
      BRAND_REFLECT_APPLY(BRAND_HAS_OWN, desc, ['writable']) &&
      desc.writable === true
    ) {
      saved = desc.value;
      if (saved !== 0) {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
        changed = true;
      }
    }
  } catch {
    /* non-writable/frozen Error.stackTraceLimit */
  }
  try {
    return fn();
  } finally {
    if (changed) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = saved;
      } catch {
        /* ignore */
      }
    }
  }
}

function hasOwn(target: object, key: PropertyKey): boolean {
  return BRAND_REFLECT_APPLY(BRAND_HAS_OWN, target, [key]);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return BRAND_ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function defineOwnField(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function hasFallbackBuiltinBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (BRAND_REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  try {
    BRAND_REFLECT_APPLY(Promise.prototype.then, value, [
      BRAND_NOOP,
      BRAND_NOOP,
    ]);
    return true;
  } catch {
    /* not a Promise */
  }
  for (const [probe, args] of BRAND_FALLBACK_PROBES) {
    if (!probe) continue;
    try {
      BRAND_REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  return false;
}

function hasExoticOrBuiltinBrand(value: object): boolean {
  if (
    value === RegExp.prototype ||
    value === Date.prototype ||
    value === Map.prototype ||
    value === Set.prototype ||
    value === WeakMap.prototype ||
    value === WeakSet.prototype ||
    (typeof WeakRef === 'function' && value === WeakRef.prototype) ||
    (typeof FinalizationRegistry === 'function' &&
      value === FinalizationRegistry.prototype) ||
    value === Promise.prototype ||
    value === Error.prototype ||
    value === ArrayBuffer.prototype
  ) {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    for (const sym of BRAND_EVENT_TARGET_SYMBOLS) {
      if (hasOwn(value, sym)) return true;
    }
    if (
      BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }

  let canCache = false;
  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
      canCache = NODE_UTIL_TYPES.isProxy?.(value) === false;
    } catch {
      return true;
    }
  }

  if (canCache && SLOT_CLEARED_OBJECTS.has(value)) {
    return false;
  }

  const exotic = runWithZeroStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined && hasFallbackBuiltinBrand(value)) {
      return true;
    }
    for (const [probe, args] of BRAND_EXTRA_PROBES) {
      if (!probe) continue;
      try {
        BRAND_REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this built-in slot */
      }
    }
    return false;
  });

  if (exotic) return true;
  if (canCache) {
    SLOT_CLEARED_OBJECTS.add(value);
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (BRAND_ARRAY_IS_ARRAY(value) || BRAND_IS_VIEW(value)) return false;
    const proto = BRAND_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    Reflect.ownKeys(value);
    return !hasExoticOrBuiltinBrand(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (BRAND_ARRAY_IS_ARRAY(value) || BRAND_IS_VIEW(value)) return false;
    Reflect.ownKeys(value);
    if (hasExoticOrBuiltinBrand(value)) return false;
    const proto = BRAND_GET_PROTO(value);
    return proto === null || proto === Object.prototype || isPlainObject(proto);
  } catch {
    return false;
  }
}

function formatValueForError(value: unknown): string {
  if (typeof value === 'symbol') {
    return Symbol.prototype.toString.call(value);
  }
  try {
    return String(value);
  } catch {
    try {
      return BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []);
    } catch {
      return '[unprintable]';
    }
  }
}

function snapshotAgentValue(
  value: unknown,
  depth: number,
  ancestors: Set<object> = new Set<object>()
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('agent registry numbers must be finite.');
    }
    return value;
  }
  if (typeof value === 'bigint' || typeof value === 'symbol') {
    throw new Error(
      'agent registry must contain only JSON-serializable values.'
    );
  }
  if (typeof value === 'function') {
    return value;
  }
  if (depth > MAX_AGENT_SNAPSHOT_DEPTH) {
    throw new Error('agent registry exceeds maximum nesting depth.');
  }
  let isArr = false;
  try {
    isArr = BRAND_ARRAY_IS_ARRAY(value);
  } catch {
    throw new Error('agent registry must contain only plain objects.');
  }
  if (isArr) {
    const arr = value as unknown[];
    if (ancestors.has(arr)) {
      throw new Error(
        'agent registry exceeds maximum nesting depth or circular reference.'
      );
    }
    let length: unknown;
    try {
      length = arr.length;
    } catch {
      throw new Error('agent registry must not contain sparse arrays.');
    }
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      Object.is(length, -0) ||
      length < 0 ||
      length > MAX_AGENT_ARRAY_LEN
    ) {
      throw new Error('agent registry must not contain sparse arrays.');
    }
    ancestors.add(arr);
    try {
      const copy: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        if (!Object.is(arr.length, length)) {
          throw new Error('agent registry array changed during normalization.');
        }
        if (!hasOwn(arr, i)) {
          throw new Error('agent registry must not contain sparse arrays.');
        }
        const item = arr[i];
        if (!Object.is(arr.length, length)) {
          throw new Error('agent registry array changed during normalization.');
        }
        defineOwnField(
          copy,
          copy.length,
          snapshotAgentValue(item, depth + 1, ancestors)
        );
      }
      if (!Object.is(arr.length, length)) {
        throw new Error('agent registry array changed during normalization.');
      }
      return copy;
    } finally {
      ancestors.delete(arr);
    }
  }
  if (!isPlainObject(value)) {
    throw new Error('agent registry must contain only plain objects.');
  }
  if (ancestors.has(value)) {
    throw new Error(
      'agent registry exceeds maximum nesting depth or circular reference.'
    );
  }
  ancestors.add(value);
  try {
    const copy = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(value)) {
      const item = value[key];
      if (typeof item === 'function') {
        continue;
      }
      defineOwnField(copy, key, snapshotAgentValue(item, depth + 1, ancestors));
    }
    return copy;
  } finally {
    ancestors.delete(value);
  }
}

function ownOption(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function isArrayBufferNative(buffer: unknown): buffer is ArrayBuffer {
  if (!buffer || typeof buffer !== 'object') return false;
  if (NODE_UTIL_TYPES?.isArrayBuffer) {
    try {
      return NODE_UTIL_TYPES.isArrayBuffer(buffer);
    } catch {
      return false;
    }
  }
  if (!BRAND_AB_LEN) return false;
  try {
    BRAND_REFLECT_APPLY(BRAND_AB_LEN, buffer, []);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (BRAND_REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true) {
        return true;
      }
    } catch {
      return true;
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function toFloat32ArrayView(value: unknown, index: number): Float32Array {
  let isFloat32 = false;
  try {
    if (BRAND_IS_VIEW(value)) {
      if (TYPED_ARRAY_TAG) {
        isFloat32 =
          BRAND_REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) === 'Float32Array';
      } else {
        isFloat32 = value instanceof Float32Array;
      }
    }
  } catch {
    isFloat32 = false;
  }
  if (!isFloat32) {
    throw new Error(`semantic.embeddings[${index}] must be a Float32Array.`);
  }
  try {
    // O(1) ValidateTypedArray rejects detached and shrunk OOB resizable views.
    BRAND_REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    const buffer = TYPED_ARRAY_BUFFER
      ? (BRAND_REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
      : (value as Float32Array).buffer;
    if (isArrayBufferNative(buffer) && isDetachedArrayBuffer(buffer)) {
      throw new Error('detached');
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (BRAND_REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number)
      : (value as Float32Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (BRAND_REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []) as number)
      : (value as Float32Array).byteLength;
    const view = new Float32Array(
      buffer,
      byteOffset,
      byteLength / Float32Array.BYTES_PER_ELEMENT
    );
    const copy = new Float32Array(view.length);
    copy.set(view);
    return copy;
  } catch {
    throw new Error(
      `semantic.embeddings[${index}] must be a non-detached Float32Array.`
    );
  }
}

export async function buildPack(
  docs: BuildInputDoc[],
  opts: BuildPackOptions = {}
): Promise<Uint8Array> {
  if (!isPlainRecord(opts)) {
    throw new Error('buildPack options must be an object.');
  }
  const format = ownOption(opts, 'format');
  if (format !== undefined && format !== 3 && format !== 4) {
    throw new Error(
      `Unsupported pack format: ${formatValueForError(format)}. Expected 3 or 4.`
    );
  }
  const graphOpt = ownOption(opts, 'graph');
  if (graphOpt !== undefined && !isPlainRecord(graphOpt)) {
    throw new Error('buildPack graph options must be an object.');
  }
  const graphEnabledOpt = graphOpt ? ownOption(graphOpt, 'enabled') : undefined;
  if (graphEnabledOpt !== undefined && typeof graphEnabledOpt !== 'boolean') {
    throw new Error('buildPack graph.enabled must be a boolean.');
  }
  const maxEdgesPerDocOpt = graphOpt
    ? ownOption(graphOpt, 'maxEdgesPerDoc')
    : undefined;
  if (
    maxEdgesPerDocOpt !== undefined &&
    (typeof maxEdgesPerDocOpt !== 'number' ||
      !Number.isSafeInteger(maxEdgesPerDocOpt) ||
      Object.is(maxEdgesPerDocOpt, -0) ||
      maxEdgesPerDocOpt < 1)
  ) {
    throw new Error(
      'buildPack graph.maxEdgesPerDoc must be a positive safe integer.'
    );
  }
  const semanticOpt = ownOption(opts, 'semantic');
  let semanticEnabled = false;
  if (semanticOpt !== undefined) {
    if (!isPlainRecord(semanticOpt)) {
      throw new Error('buildPack semantic options must be an object.');
    }
    const enabled = ownOption(semanticOpt, 'enabled');
    if (typeof enabled !== 'boolean') {
      throw new Error('buildPack semantic.enabled must be a boolean.');
    }
    semanticEnabled = enabled;
  }
  const normalizedDocs = validateDocs(docs);

  // Preserve source text exactly. Tokenization is an indexing concern; the
  // stored block is also the evidence/citation surface returned to callers.
  const blocks: Block[] = normalizedDocs.map((d, i) => ({
    id: i,
    text: d.text,
    heading: d.heading,
  }));

  // Build index and capture block token lengths in a single tokenization pass.
  const { lexicon, postings, blockTokenLens } = buildIndexWithTokenLens(blocks);

  let totalTokens = 0;
  for (let i = 0; i < blockTokenLens.length; i++) {
    totalTokens += blockTokenLens[i];
  }
  const avgBlockLen = blocks.length ? totalTokens / blocks.length : 1;

  const agents = normalizeAgents(
    ownOption(opts, 'agents') as BuildPackOptions['agents']
  );
  const graphEnabled = (graphEnabledOpt as boolean | undefined) ?? true;
  const maxEdgesPerDoc = maxEdgesPerDocOpt as number | undefined;
  const claimGraph = graphEnabled
    ? buildClaimGraph(normalizedDocs, {
        maxEdgesPerDoc,
      })
    : null;

  const analyzer = resolveAnalyzerProfile(
    ownOption(opts, 'analyzer') as BuildPackOptions['analyzer']
  );
  const meta = {
    version: 3,
    analyzer: {
      id: analyzer.id,
      version: analyzer.version,
      digest: analyzerProfileDigest(analyzer),
    },
    stats: {
      docs: normalizedDocs.length,
      blocks: blocks.length,
      terms: lexicon.length,
      avgBlockLen,
    },
    ...(agents ? { agents } : {}),
    ...(claimGraph
      ? {
          claimGraph: {
            version: 1 as const,
            nodes: claimGraph.nodes.length,
            edges: claimGraph.edges.length,
          },
        }
      : {}),
  };

  const semanticConfig = semanticOpt as
    NonNullable<BuildPackOptions['semantic']> | undefined;
  const semanticData =
    semanticEnabled && semanticConfig
      ? buildSemanticData(blocks.length, semanticConfig)
      : undefined;

  if (format !== 3) {
    const pack: Pack = {
      meta,
      lexicon: new Map(lexicon),
      postings,
      blocks: normalizedDocs.map((d) => d.text),
      headings: normalizedDocs.map((d) => d.heading ?? null),
      docIds: normalizedDocs.map((d) => d.id ?? null),
      namespaces: normalizedDocs.map((d) => d.namespace ?? null),
      blockTokenLens,
      semantic: semanticData
        ? {
            version: 1,
            modelId: semanticData.modelId,
            dims: semanticData.dims,
            encoding: 'int8_l2norm',
            perVectorScale: true,
            vecs: semanticData.vecs,
            scales: semanticData.scales,
          }
        : undefined,
      claimGraph: claimGraph ?? undefined,
    };
    return serializePackV4(pack, normalizedDocs);
  }

  // Persist blocks as objects to optionally carry heading/docId/token length.
  const blocksPayload = blocks.map((b, i) => ({
    text: b.text,
    heading: b.heading ?? null,
    docId: normalizedDocs[i]?.id ?? null,
    namespace: normalizedDocs[i]?.namespace ?? null,
    len: blockTokenLens[i] ?? 0,
  }));

  // Encode sections
  const enc = getTextEncoder();
  const metaBytes = enc.encode(JSON.stringify(meta));
  const lexBytes = enc.encode(JSON.stringify(lexicon));
  const blocksBytes = enc.encode(JSON.stringify(blocksPayload));

  const semanticSection = semanticData
    ? encodeSemanticSectionV3(semanticData)
    : undefined;
  const semBytes = semanticSection
    ? enc.encode(JSON.stringify(semanticSection.semJson))
    : undefined;
  const semBlob = semanticSection?.semBlob;
  const graphBytes = claimGraph
    ? enc.encode(JSON.stringify(claimGraph))
    : undefined;

  const totalLength =
    4 +
    metaBytes.length +
    4 +
    lexBytes.length +
    4 +
    postings.length * 4 +
    4 +
    blocksBytes.length +
    (semanticEnabled && semBytes && semBlob
      ? 4 + semBytes.length + 4 + semBlob.length
      : 0) +
    (graphBytes ? 4 + graphBytes.length : 0);

  const out = new Uint8Array(totalLength);
  const dv = new DataView(out.buffer);
  let offset = 0;

  // meta
  dv.setUint32(offset, metaBytes.length, true);
  offset += 4;
  out.set(metaBytes, offset);
  offset += metaBytes.length;

  // lexicon
  dv.setUint32(offset, lexBytes.length, true);
  offset += 4;
  out.set(lexBytes, offset);
  offset += lexBytes.length;

  // postings (alignment-safe via DataView)
  dv.setUint32(offset, postings.length, true);
  offset += 4;
  for (let i = 0; i < postings.length; i++) {
    dv.setUint32(offset, postings[i], true);
    offset += 4;
  }

  // blocks
  dv.setUint32(offset, blocksBytes.length, true);
  offset += 4;
  out.set(blocksBytes, offset);
  offset += blocksBytes.length;

  if (semanticEnabled && semBytes && semBlob) {
    dv.setUint32(offset, semBytes.length, true);
    offset += 4;
    out.set(semBytes, offset);
    offset += semBytes.length;
    dv.setUint32(offset, semBlob.length, true);
    offset += 4;
    out.set(semBlob, offset);
    offset += semBlob.length;
  }

  if (graphBytes) {
    dv.setUint32(offset, graphBytes.length, true);
    offset += 4;
    out.set(graphBytes, offset);
  }

  return out;
}

function normalizeAgents(
  input?: BuildPackOptions['agents']
): AgentRegistry | undefined {
  if (input === undefined) return undefined;
  const rawRegistry = safeIsArray(input)
    ? { version: 1 as const, agents: input }
    : input;
  const snapshot = snapshotAgentValue(rawRegistry, 1) as AgentRegistry;
  validateAgentRegistry(snapshot);
  return snapshot;
}

type SemanticData = {
  modelId: string;
  dims: number;
  vecs: Int8Array;
  scales: Uint16Array;
};

function buildSemanticData(
  blockCount: number,
  semantic: NonNullable<BuildPackOptions['semantic']>
): SemanticData {
  const modelId = ownOption(semantic, 'modelId');
  if (typeof modelId !== 'string' || !modelId.trim()) {
    throw new Error('semantic.modelId must be a non-empty string.');
  }
  const embeddings = ownOption(semantic, 'embeddings');
  let embLen: unknown;
  const isEmbArr = safeIsArray(embeddings);
  if (isEmbArr) {
    try {
      embLen = embeddings.length;
    } catch {
      embLen = -1;
    }
  }
  if (!isEmbArr || !Object.is(embLen, blockCount)) {
    throw new Error(
      `semantic.embeddings must be provided with one embedding per block (expected ${blockCount}).`
    );
  }

  const quantizationOpt = ownOption(semantic, 'quantization');
  if (quantizationOpt !== undefined && !isPlainRecord(quantizationOpt)) {
    throw new Error('semantic.quantization must be an object.');
  }
  const quantizationType = quantizationOpt
    ? ownOption(quantizationOpt, 'type')
    : undefined;
  if (quantizationType !== undefined && quantizationType !== 'int8_l2norm') {
    throw new Error(
      `Unsupported semantic quantization type: ${formatValueForError(quantizationType)}`
    );
  }
  const perVectorScale = quantizationOpt
    ? ownOption(quantizationOpt, 'perVectorScale')
    : undefined;
  if (perVectorScale !== undefined && perVectorScale !== true) {
    throw new Error('semantic.quantization.perVectorScale must be true.');
  }

  const normalizedEmbeddings: Float32Array[] = [];
  let dims = 0;
  for (let i = 0; i < blockCount; i++) {
    let curLen: unknown;
    let present = false;
    let rawEmbedding: unknown;
    let postLen: unknown;
    try {
      curLen = embeddings.length;
      if (!Object.is(curLen, blockCount)) {
        throw new Error(
          `semantic.embeddings must be provided with one embedding per block (expected ${blockCount}).`
        );
      }
      present = hasOwn(embeddings, i);
      rawEmbedding = present ? embeddings[i] : undefined;
      postLen = embeddings.length;
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.startsWith('semantic.embeddings must be provided')
      ) {
        throw err;
      }
      throw new Error(
        `semantic.embeddings must be provided with one embedding per block (expected ${blockCount}).`
      );
    }
    if (!present) {
      throw new Error(`semantic.embeddings[${i}] must be a Float32Array.`);
    }
    if (!Object.is(postLen, blockCount)) {
      throw new Error(
        `semantic.embeddings must be provided with one embedding per block (expected ${blockCount}).`
      );
    }
    const embedding = toFloat32ArrayView(rawEmbedding, i);
    if (i === 0) {
      dims = embedding.length;
      if (!dims) {
        throw new Error(
          'semantic.embeddings must contain vectors with non-zero dimensions.'
        );
      }
    } else if (embedding.length !== dims) {
      throw new Error(
        `semantic.embeddings[${i}] dims mismatch: expected ${dims}, got ${embedding.length}.`
      );
    }
    for (let j = 0; j < embedding.length; j++) {
      if (!Number.isFinite(embedding[j])) {
        throw new Error(
          `semantic.embeddings[${i}] must contain only finite numbers.`
        );
      }
    }
    normalizedEmbeddings.push(embedding);
  }
  let endLen: unknown;
  try {
    endLen = embeddings.length;
  } catch {
    endLen = -1;
  }
  if (
    !Object.is(endLen, blockCount) ||
    normalizedEmbeddings.length !== blockCount
  ) {
    throw new Error(
      `semantic.embeddings must be provided with one embedding per block (expected ${blockCount}).`
    );
  }
  if (!dims) {
    throw new Error(
      'semantic.embeddings must contain vectors with non-zero dimensions.'
    );
  }

  const vecs = new Int8Array(normalizedEmbeddings.length * dims);
  const scales = new Uint16Array(normalizedEmbeddings.length);

  for (let i = 0; i < normalizedEmbeddings.length; i++) {
    const { q, scale } = quantizeEmbeddingInt8L2Norm(normalizedEmbeddings[i]);
    vecs.set(q, i * dims);
    scales[i] = encodeScaleF16(scale);
  }

  return { modelId, dims, vecs, scales };
}

function encodeSemanticSectionV3(data: SemanticData): {
  semJson: object;
  semBlob: Uint8Array;
} {
  const { modelId, dims, vecs, scales } = data;
  const vecByteOffset = 0;
  const vecByteLength = vecs.byteLength;
  const scalesByteOffset = vecByteLength;
  const scalesByteLength = scales.byteLength;

  const semBlob = new Uint8Array(vecByteLength + scalesByteLength);
  semBlob.set(
    new Uint8Array(vecs.buffer, vecs.byteOffset, vecByteLength),
    vecByteOffset
  );
  semBlob.set(
    new Uint8Array(scales.buffer, scales.byteOffset, scalesByteLength),
    scalesByteOffset
  );

  const semJson = {
    version: 1,
    modelId,
    dims,
    encoding: 'int8_l2norm',
    perVectorScale: true,
    blocks: {
      vectors: { byteOffset: vecByteOffset, length: vecs.length },
      scales: {
        byteOffset: scalesByteOffset,
        length: scales.length,
        encoding: 'float16',
      },
    },
  };

  return { semJson, semBlob };
}

function validateDocs(docs: BuildInputDoc[]): BuildInputDoc[] {
  if (!safeIsArray(docs)) {
    throw new Error(
      'buildPack expects an array of docs: [{ text, id?, heading?, namespace? }, ...]'
    );
  }

  let docCount: unknown;
  try {
    docCount = docs.length;
  } catch {
    throw new Error('buildPack docs array changed during normalization.');
  }
  if (
    typeof docCount !== 'number' ||
    !Number.isSafeInteger(docCount) ||
    Object.is(docCount, -0) ||
    docCount < 0 ||
    docCount > MAX_BUILD_DOCS
  ) {
    throw new Error(
      'buildPack expects an array of docs: [{ text, id?, heading?, namespace? }, ...]'
    );
  }

  const validated: BuildInputDoc[] = [];
  for (let i = 0; i < docCount; i++) {
    if (!Object.is(docs.length, docCount)) {
      throw new Error('buildPack docs array changed during normalization.');
    }
    if (!hasOwn(docs, i)) {
      throw new Error(
        `Invalid doc at index ${i}: expected an object with a string "text" field.`
      );
    }
    const doc = docs[i];
    if (!Object.is(docs.length, docCount)) {
      throw new Error('buildPack docs array changed during normalization.');
    }
    if (!isPlainRecord(doc)) {
      throw new Error(
        `Invalid doc at index ${i}: expected an object with a string "text" field.`
      );
    }
    const text = ownOption(doc, 'text');
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error(
        `Invalid doc at index ${i}: "text" must be a non-empty string.`
      );
    }
    const id = ownOption(doc, 'id');
    if (id !== undefined && typeof id !== 'string') {
      throw new Error(
        `Invalid doc at index ${i}: "id" must be a string when provided.`
      );
    }
    const heading = ownOption(doc, 'heading');
    if (heading !== undefined && typeof heading !== 'string') {
      throw new Error(
        `Invalid doc at index ${i}: "heading" must be a string when provided.`
      );
    }
    const namespace = ownOption(doc, 'namespace');
    if (namespace !== undefined && typeof namespace !== 'string') {
      throw new Error(
        `Invalid doc at index ${i}: "namespace" must be a string when provided.`
      );
    }
    const snapshot: BuildInputDoc = { text };
    if (id !== undefined) defineOwnField(snapshot, 'id', id);
    if (heading !== undefined) defineOwnField(snapshot, 'heading', heading);
    if (namespace !== undefined) {
      defineOwnField(snapshot, 'namespace', namespace);
    }
    if (!Object.is(docs.length, docCount)) {
      throw new Error('buildPack docs array changed during normalization.');
    }
    validated.push(snapshot);
  }
  if (!Object.is(docs.length, docCount)) {
    throw new Error('buildPack docs array changed during normalization.');
  }
  return validated;
}
