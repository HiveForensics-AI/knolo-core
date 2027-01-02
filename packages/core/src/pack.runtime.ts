/*
 * pack.runtime.ts
 *
 * Runtime-safe pack mounting for browser and React Native environments.
 * No Node stdlib imports are allowed in this module.
 */

import { getTextDecoder } from './utils/utf8.js';
import type { AgentRegistry } from './agent.js';
import { validateAgentRegistry } from './agent.js';
import type { ClaimGraph } from './graph/claim_graph.js';
import { validateClaimGraph } from './graph/claim_graph.js';
import { isPackV4, parsePackV4 } from './pack.v4.js';

export type MountOptions = { src: string | ArrayBufferLike | Uint8Array };

export type PackMeta = {
  version: number;
  stats: { docs: number; blocks: number; terms: number; avgBlockLen?: number };
  agents?: AgentRegistry;
  claimGraph?: { version: 1; nodes: number; edges: number };
  format?: 'legacy' | 'v4';
  analyzer?: { id: string; digest: string; version: number };
  manifestDigest?: string;
  packDigest?: string;
};

export type PackChunk = {
  id: number;
  parentId?: number;
  text: string;
  displayText?: string;
  fieldedText?: string;
  heading?: string | null;
  docId?: string | null;
  namespace?: string | null;
  len?: number;
  span?: { start: number; end: number; lineStart?: number; lineEnd?: number };
  kind?: 'document' | 'markdown' | 'code' | 'json' | 'table';
  codeSymbols?: string[];
  paths?: string[];
  tableHeaders?: string[];
};

export type Pack = {
  meta: PackMeta;
  lexicon: Map<string, number>;
  postings: Uint32Array;
  vqfLexicalIndex?: Uint8Array;
  blocks: string[];
  headings?: (string | null)[];
  docIds?: (string | null)[];
  namespaces?: (string | null)[];
  blockTokenLens?: number[];
  chunks?: PackChunk[];
  semantic?: {
    version: 1;
    modelId: string;
    dims: number;
    encoding: 'int8_l2norm';
    perVectorScale: boolean;
    vecs: Int8Array;
    scales?: Uint16Array;
  };
  claimGraph?: ClaimGraph;
};

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const MAX_FETCH_PACK_BYTES = 128 * 1024 * 1024;
const LONE_SURROGATE_RE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const SCHEME_PREFIX_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):/u;
const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;

type NodeUtilTypes = {
  isNativeError(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isMapIterator(value: unknown): boolean;
  isSetIterator(value: unknown): boolean;
  isAnyArrayBuffer(value: unknown): boolean;
  isArrayBufferView(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isExternal(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      return mod?.types;
    }
  } catch {
    /* ignore non-Node runtimes */
  }
  return undefined;
})();

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const MAP_ITER_NEXT = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const SET_ITER_NEXT = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = (): void => {};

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

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [DATE_VALUE_OF, []],
  [REGEXP_SOURCE_GET, []],
  [MAP_SIZE_GET, []],
  [SET_SIZE_GET, []],
  [arrayBufferByteLengthGetter, []],
  [sharedArrayBufferByteLengthGetter, []],
  [DATA_VIEW_BYTE_LENGTH_GET, []],
  [WEAK_MAP_HAS, [SENTINEL_OBJ]],
  [WEAK_SET_HAS, [SENTINEL_OBJ]],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [BOXED_BOOLEAN_VALUE_OF, []],
  [BOXED_NUMBER_VALUE_OF, []],
  [BOXED_STRING_VALUE_OF, []],
  [BOXED_BIGINT_VALUE_OF, []],
  [BOXED_SYMBOL_VALUE_OF, []],
];

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasExoticBrand(value: object): boolean {
  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isPromise(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isMapIterator(value) ||
        NODE_UTIL_TYPES.isSetIterator(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isArrayBufferView(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isExternal(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    try {
      if (value instanceof Error) return true;
    } catch {
      return true;
    }
    if (typedArrayTagGetter !== undefined) {
      try {
        if (REFLECT_APPLY(typedArrayTagGetter, value, []) !== undefined) {
          return true;
        }
      } catch {
        /* not a TypedArray */
      }
    }
    try {
      REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      return true;
    } catch {
      /* not a Promise */
    }
    for (const [probe, args] of FALLBACK_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  try {
    return typeof arrayBufferByteLengthGetter?.call(value) === 'number';
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !sharedArrayBufferByteLengthGetter ||
    !value ||
    typeof value !== 'object'
  ) {
    return false;
  }
  try {
    return typeof sharedArrayBufferByteLengthGetter.call(value) === 'number';
  } catch {
    return false;
  }
}

function isTypedArrayWithTag(value: unknown, tag: string): boolean {
  if (!value || typeof value !== 'object') return false;
  try {
    if (!ArrayBuffer.isView(value)) return false;
    return typedArrayTagGetter?.call(value) === tag;
  } catch {
    return false;
  }
}

function isAttachedArrayBuffer(buf: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    try {
      return !arrayBufferDetachedGetter.call(buf);
    } catch {
      return false;
    }
  }
  try {
    arrayBufferSlice.call(buf, 0, 0);
    return true;
  } catch {
    return false;
  }
}

function assertAttachedArrayBuffer(buf: ArrayBuffer, message: string): void {
  if (!isAttachedArrayBuffer(buf)) {
    throw new TypeError(message);
  }
}

export function hasSemantic(pack: Pack): boolean {
  try {
    if (!pack || typeof pack !== 'object' || ARRAY_IS_ARRAY(pack)) return false;
    const sem = ownField(pack, 'semantic');
    if (!isPlainObject(sem)) return false;
    const dims = ownField(sem, 'dims');
    const vecs = ownField(sem, 'vecs');
    if (!isNonNegativeSafeInt(dims) || dims < 1) return false;
    if (!isTypedArrayWithTag(vecs, 'Int8Array')) return false;
    const view = vecs as Int8Array;
    const viewBuf = typedArrayBufferGetter
      ? (REFLECT_APPLY(typedArrayBufferGetter, view, []) as ArrayBufferLike)
      : view.buffer;
    if (isArrayBuffer(viewBuf) && !isAttachedArrayBuffer(viewBuf)) {
      return false;
    }
    const viewLen = view.length;
    if (viewLen === 0 || viewLen % dims !== 0) {
      return false;
    }
    const perVectorScale = ownField(sem, 'perVectorScale');
    if (perVectorScale !== undefined && typeof perVectorScale !== 'boolean') {
      return false;
    }
    const scales = ownField(sem, 'scales');
    if (scales === undefined) {
      return perVectorScale !== true;
    }
    if (!isTypedArrayWithTag(scales, 'Uint16Array')) return false;
    const scaleView = scales as Uint16Array;
    const scaleBuf = typedArrayBufferGetter
      ? (REFLECT_APPLY(
          typedArrayBufferGetter,
          scaleView,
          []
        ) as ArrayBufferLike)
      : scaleView.buffer;
    if (isArrayBuffer(scaleBuf) && !isAttachedArrayBuffer(scaleBuf)) {
      return false;
    }
    return scaleView.length === viewLen / dims;
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function ownField<T extends object, K extends keyof T>(
  value: T,
  key: K
): T[K] | undefined {
  try {
    return REFLECT_APPLY(HAS_OWN, value, [key]) ? value[key] : undefined;
  } catch {
    return undefined;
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

// String() throws for a null-prototype object; keep the intended error.
function describeValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

export async function mountPack(opts: MountOptions): Promise<Pack> {
  if (!isPlainObject(opts)) {
    throw new TypeError(
      'mountPack requires an options object with an own src property.'
    );
  }
  let hasSrc = false;
  let srcVal: unknown;
  try {
    hasSrc = REFLECT_APPLY(HAS_OWN, opts, ['src']);
    if (hasSrc) srcVal = opts.src;
  } catch {
    throw new TypeError(
      'mountPack requires an options object with an own src property.'
    );
  }
  if (!hasSrc) {
    throw new TypeError(
      'mountPack requires an options object with an own src property.'
    );
  }
  const buf = await resolveToBuffer(srcVal as MountOptions['src']);
  return mountPackFromBuffer(buf);
}

export function mountPackFromBuffer(buf: ArrayBuffer): Pack {
  if (!isArrayBuffer(buf)) {
    throw new TypeError('Invalid pack buffer: expected ArrayBuffer.');
  }
  assertAttachedArrayBuffer(
    buf,
    'Invalid pack buffer: ArrayBuffer is detached.'
  );
  let normalizedBuf: ArrayBuffer;
  if (buf instanceof ArrayBuffer) {
    normalizedBuf = buf;
  } else {
    const crossRealm = buf as ArrayBuffer;
    const copy = new Uint8Array(crossRealm.byteLength);
    copy.set(new Uint8Array(crossRealm));
    normalizedBuf = copy.buffer;
  }
  if (isPackV4(normalizedBuf)) return parsePackV4(normalizedBuf);
  const otherBytes = describeOtherBytes(normalizedBuf);
  if (otherBytes) throw new Error(`Invalid or truncated pack: ${otherBytes}`);
  if (normalizedBuf.byteLength < 16)
    throw new Error('Invalid or truncated pack: missing legacy header.');
  const dv = new DataView(normalizedBuf);
  const dec = getTextDecoder();
  let offset = 0;

  const metaLen = readLength(dv, offset, normalizedBuf.byteLength, 'metadata');
  offset += 4;
  const metaJson = dec.decode(new Uint8Array(normalizedBuf, offset, metaLen));
  offset += metaLen;
  const parsedMeta: unknown = JSON.parse(metaJson);
  if (!isPlainObject(parsedMeta)) {
    throw new Error('Invalid legacy pack metadata.');
  }
  const meta = parsedMeta as unknown as PackMeta;
  const metaVersion = ownField(meta, 'version');
  if (!isNonNegativeSafeInt(metaVersion) || metaVersion < 1 || metaVersion > 3)
    throw new Error(
      `Unsupported legacy pack version: ${describeValue(metaVersion)}.`
    );
  const metaAgents = ownField(meta, 'agents');
  if (metaAgents !== undefined) {
    validateAgentRegistry(metaAgents);
  }

  const lexLen = readLength(dv, offset, normalizedBuf.byteLength, 'lexicon');
  offset += 4;
  const lexJson = dec.decode(new Uint8Array(normalizedBuf, offset, lexLen));
  offset += lexLen;
  const lexEntries: unknown = JSON.parse(lexJson);
  if (!Array.isArray(lexEntries)) {
    throw new Error('Invalid legacy pack lexicon.');
  }
  const lexicon = new Map<string, number>();
  for (let i = 0; i < lexEntries.length; i++) {
    const entry = lexEntries[i];
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      typeof entry[0] !== 'string' ||
      !isNonNegativeSafeInt(entry[1])
    ) {
      throw new Error('Invalid legacy pack lexicon entry.');
    }
    if (lexicon.has(entry[0])) {
      throw new Error('Invalid legacy pack lexicon: duplicate term.');
    }
    lexicon.set(entry[0], entry[1]);
  }

  if (offset + 4 > normalizedBuf.byteLength)
    throw new Error('Invalid or truncated pack: missing postings length.');
  const postCount = dv.getUint32(offset, true);
  if (postCount > 128 * 1024 * 1024)
    throw new Error('Legacy postings declaration exceeds safety limit.');
  offset += 4;
  if (postCount * 4 > normalizedBuf.byteLength - offset)
    throw new Error('Invalid or truncated pack: postings exceeds payload.');
  const postings = new Uint32Array(postCount);
  for (let i = 0; i < postCount; i++) {
    postings[i] = dv.getUint32(offset, true);
    offset += 4;
  }

  const blocksLen = readLength(dv, offset, normalizedBuf.byteLength, 'blocks');
  offset += 4;
  const blocksJson = dec.decode(
    new Uint8Array(normalizedBuf, offset, blocksLen)
  );
  offset += blocksLen;
  const parsed: unknown = JSON.parse(blocksJson);
  if (!Array.isArray(parsed)) {
    throw new Error('Invalid legacy pack blocks.');
  }

  let blocks: string[] = [];
  let headings: (string | null)[] | undefined;
  let docIds: (string | null)[] | undefined;
  let namespaces: (string | null)[] | undefined;
  let blockTokenLens: number[] | undefined;

  if (parsed.length > 0 && typeof parsed[0] === 'string') {
    for (let i = 0; i < parsed.length; i++) {
      if (typeof parsed[i] !== 'string') {
        throw new Error('Invalid legacy pack blocks.');
      }
    }
    blocks = parsed as string[];
  } else {
    blocks = [];
    headings = [];
    docIds = [];
    namespaces = [];
    blockTokenLens = [];
    for (let i = 0; i < parsed.length; i++) {
      const it = parsed[i];
      if (!isPlainObject(it)) {
        throw new Error('Invalid legacy pack block entry.');
      }
      const text = ownField(it, 'text');
      const heading = ownField(it, 'heading');
      const docId = ownField(it, 'docId');
      const namespace = ownField(it, 'namespace');
      const len = ownField(it, 'len');
      if (
        typeof text !== 'string' ||
        (heading !== undefined &&
          heading !== null &&
          typeof heading !== 'string') ||
        (docId !== undefined && docId !== null && typeof docId !== 'string') ||
        (namespace !== undefined &&
          namespace !== null &&
          typeof namespace !== 'string') ||
        (len !== undefined && !isNonNegativeSafeInt(len))
      ) {
        throw new Error('Invalid legacy pack block entry.');
      }
      blocks.push(text);
      headings.push(heading ?? null);
      docIds.push(docId ?? null);
      namespaces.push(namespace ?? null);
      blockTokenLens.push(len ?? 0);
    }
  }

  if (blocks.length > 10_000_000) {
    throw new Error('Invalid legacy pack block count.');
  }

  let semantic: Pack['semantic'];
  let claimGraph: ClaimGraph | undefined;

  while (offset < normalizedBuf.byteLength) {
    const sectionStart = offset;
    if (normalizedBuf.byteLength - offset < 4) break;
    const jsonLen = dv.getUint32(offset, true);
    offset += 4;
    if (jsonLen < 0 || offset + jsonLen > normalizedBuf.byteLength) {
      offset = sectionStart;
      break;
    }

    let sectionParsed: unknown;
    try {
      const json = dec.decode(new Uint8Array(normalizedBuf, offset, jsonLen));
      sectionParsed = JSON.parse(json);
    } catch {
      offset = sectionStart;
      break;
    }
    offset += jsonLen;

    if (!semantic && looksLikeSemanticJson(sectionParsed)) {
      if (normalizedBuf.byteLength - offset < 4) {
        throw new Error(
          'Invalid or truncated pack: missing semantic blob length.'
        );
      }
      const semBlobLen = dv.getUint32(offset, true);
      offset += 4;
      if (semBlobLen < 0 || offset + semBlobLen > normalizedBuf.byteLength) {
        throw new Error(
          'Invalid or truncated pack: semantic blob exceeds payload.'
        );
      }
      const semBlob = new Uint8Array(normalizedBuf, offset, semBlobLen);
      offset += semBlobLen;
      semantic = parseSemanticSection(sectionParsed, semBlob, blocks.length);
      continue;
    }

    const graph = validateClaimGraph(sectionParsed);
    if (!claimGraph && graph) {
      claimGraph = graph;
      continue;
    }

    offset = sectionStart;
    break;
  }

  const rawStats = ownField(meta, 'stats');
  if (rawStats !== undefined) {
    if (!isPlainObject(rawStats)) {
      throw new Error('Invalid legacy pack metadata stats.');
    }
    const declaredBlocks = ownField(rawStats, 'blocks');
    if (
      declaredBlocks !== undefined &&
      (!isNonNegativeSafeInt(declaredBlocks) ||
        declaredBlocks !== blocks.length)
    ) {
      throw new Error('Invalid legacy pack block count.');
    }
  }
  return {
    meta,
    lexicon,
    postings,
    blocks,
    headings,
    docIds,
    namespaces,
    blockTokenLens,
    semantic,
    claimGraph,
  };
}

/** Name bytes of another kind, which would otherwise look like a cut-off pack. */
function describeOtherBytes(buf: ArrayBuffer): string | undefined {
  const start = String.fromCharCode(
    ...new Uint8Array(buf, 0, Math.min(buf.byteLength, 32))
  );
  if (start.startsWith('KNLOV5\0\0')) {
    return 'this is a V5 Knowledge Image. Open it with mountKnowledgeImageV5().';
  }
  // A legacy pack starts with a length, which is over 150 MB if its bytes are text.
  // The text can hold a secret, so the message does not repeat it.
  if (/^[\t\n\r -~]+$/.test(start)) {
    return 'this is a text file, such as an HTML or JSON error from a server or a Git LFS pointer.';
  }
  return undefined;
}

function readLength(
  dv: DataView,
  offset: number,
  total: number,
  label: string
): number {
  if (offset < 0 || offset + 4 > total)
    throw new Error(`Invalid or truncated pack: missing ${label} length.`);
  const length = dv.getUint32(offset, true);
  if (length > total - offset - 4)
    throw new Error(`Invalid or truncated pack: ${label} exceeds payload.`);
  return length;
}

function looksLikeSemanticJson(
  parsed: unknown
): parsed is Record<string, unknown> {
  if (!isPlainObject(parsed)) return false;
  if (
    ownField(parsed, 'version') !== 1 ||
    ownField(parsed, 'encoding') !== 'int8_l2norm'
  ) {
    return false;
  }
  const semBlocks = ownField(parsed, 'blocks');
  if (!isPlainObject(semBlocks)) return false;
  const vectors = ownField(semBlocks, 'vectors');
  if (!isPlainObject(vectors)) return false;
  return (
    typeof ownField(vectors, 'byteOffset') === 'number' &&
    typeof ownField(vectors, 'length') === 'number'
  );
}

function parseSemanticSection(
  sem: Record<string, unknown>,
  blob: Uint8Array,
  blockCount: number
): Pack['semantic'] {
  const semBlocks = ownField(sem, 'blocks') as Record<string, unknown>;
  const vectors = ownField(semBlocks, 'vectors') as Record<string, unknown>;
  const scales = ownField(semBlocks, 'scales');
  const vecOffset = ownField(vectors, 'byteOffset');
  const vecLen = ownField(vectors, 'length');
  if (
    !isNonNegativeSafeInt(vecOffset) ||
    !isNonNegativeSafeInt(vecLen) ||
    vecOffset + vecLen > blob.byteLength
  ) {
    throw new Error('Invalid legacy pack semantic vector bounds.');
  }

  const dims = ownField(sem, 'dims');
  const expectedVecLen =
    isNonNegativeSafeInt(dims) && dims >= 1 ? blockCount * dims : -1;
  if (
    !isNonNegativeSafeInt(dims) ||
    dims < 1 ||
    !Number.isSafeInteger(expectedVecLen) ||
    vecLen !== expectedVecLen
  ) {
    throw new Error(
      'Invalid legacy pack semantic dimensions or vector alignment.'
    );
  }

  const modelId = ownField(sem, 'modelId');
  if (modelId !== undefined && typeof modelId !== 'string') {
    throw new Error('Invalid legacy pack semantic modelId.');
  }

  const perVectorScale = ownField(sem, 'perVectorScale');
  if (perVectorScale !== undefined && typeof perVectorScale !== 'boolean') {
    throw new Error('Invalid legacy pack semantic perVectorScale.');
  }

  const vecs = new Int8Array(vecLen);
  vecs.set(new Int8Array(blob.buffer, blob.byteOffset + vecOffset, vecLen));

  let scaleView: Uint16Array | undefined;
  if (scales !== undefined) {
    if (!isPlainObject(scales)) {
      throw new Error('Invalid legacy pack semantic scale bounds.');
    }
    const scaleLen = ownField(scales, 'length');
    const scaleOffset = ownField(scales, 'byteOffset');
    const scaleByteLen = isNonNegativeSafeInt(scaleLen) ? scaleLen * 2 : -1;
    if (
      !isNonNegativeSafeInt(scaleOffset) ||
      !isNonNegativeSafeInt(scaleLen) ||
      !Number.isSafeInteger(scaleByteLen) ||
      scaleOffset + scaleByteLen > blob.byteLength
    ) {
      throw new Error('Invalid legacy pack semantic scale bounds.');
    }
    if (scaleLen !== blockCount) {
      throw new Error('Invalid legacy pack semantic scale alignment.');
    }
    if (
      vecOffset + vecLen > scaleOffset &&
      scaleOffset + scaleByteLen > vecOffset
    ) {
      throw new Error(
        'Invalid legacy pack semantic bounds: vectors and scales overlap.'
      );
    }
    const dv = new DataView(
      blob.buffer,
      blob.byteOffset + scaleOffset,
      scaleLen * 2
    );
    scaleView = new Uint16Array(scaleLen);
    for (let i = 0; i < scaleLen; i++) {
      scaleView[i] = dv.getUint16(i * 2, true);
    }
  } else if (perVectorScale === true) {
    throw new Error(
      'Invalid legacy pack semantic scales: required when perVectorScale is true.'
    );
  }

  return {
    version: 1,
    modelId: modelId ?? '',
    dims,
    encoding: 'int8_l2norm',
    perVectorScale: perVectorScale ?? false,
    vecs,
    scales: scaleView,
  };
}

function readResponseContentLength(res: Response): number | undefined {
  try {
    const raw = res.headers?.get?.('content-length');
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!/^[0-9]+$/u.test(trimmed)) return undefined;
    const n = Number(trimmed);
    if (!Number.isSafeInteger(n)) return Number.POSITIVE_INFINITY;
    return n >= 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

async function cancelResponseBody(res: Response): Promise<void> {
  try {
    if (res.body && typeof res.body.cancel === 'function') {
      await res.body.cancel();
    }
  } catch {
    /* ignore cancel error */
  }
}

async function readBoundedResponseBuffer(
  res: Response,
  maxBytes: number
): Promise<ArrayBuffer> {
  const contentLength = readResponseContentLength(res);
  if (contentLength !== undefined && contentLength > maxBytes) {
    await cancelResponseBody(res);
    throw new Error(
      `Failed to fetch pack: response exceeds ${maxBytes} byte limit.`
    );
  }
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        const chunk = step.value;
        if (!(chunk instanceof Uint8Array) || chunk.byteLength === 0) continue;
        if (total + chunk.byteLength > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error(
            `Failed to fetch pack: response exceeds ${maxBytes} byte limit.`
          );
        }
        chunks.push(Uint8Array.from(chunk));
        total += chunk.byteLength;
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        /* ignore releaseLock error */
      }
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out.buffer;
  }
  const buf = await res.arrayBuffer();
  if (!isArrayBuffer(buf)) {
    throw new TypeError('Failed to fetch pack: expected ArrayBuffer response.');
  }
  if (buf.byteLength > maxBytes) {
    throw new Error(
      `Failed to fetch pack: response exceeds ${maxBytes} byte limit.`
    );
  }
  return buf;
}

async function resolveToBuffer(src: MountOptions['src']): Promise<ArrayBuffer> {
  if (typeof src === 'string') {
    if (
      !src.trim() ||
      src.includes('\0') ||
      /[\u0000-\u001f\u007f]/.test(src) ||
      LONE_SURROGATE_RE.test(src)
    ) {
      throw new TypeError(
        'mountPack({src}) URL must be a non-empty string without NUL, control characters, or lone surrogates.'
      );
    }
    const trimmed = src.trim();
    let parsedUrl: URL | undefined;
    try {
      parsedUrl = new URL(trimmed);
    } catch {
      parsedUrl = undefined;
    }
    if (parsedUrl) {
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new TypeError(
          `Unsupported mountPack URL protocol: ${parsedUrl.protocol}`
        );
      }
      if (parsedUrl.username || parsedUrl.password) {
        throw new TypeError(
          'mountPack URL must not include embedded credentials.'
        );
      }
    } else {
      const schemeMatch = SCHEME_PREFIX_RE.exec(trimmed);
      if (schemeMatch) {
        const scheme = `${schemeMatch[1]!.toLowerCase()}:`;
        if (scheme !== 'http:' && scheme !== 'https:') {
          throw new TypeError(`Unsupported mountPack URL protocol: ${scheme}`);
        }
      }
    }
    let res: Response;
    try {
      res = await fetch(src, { redirect: 'error' });
    } catch {
      throw new Error(
        'mountPack({src: string}) expects an http(s) URL without redirects. For local files, load bytes in your app and pass Uint8Array/ArrayBuffer.'
      );
    }
    if (
      res.type === 'opaqueredirect' ||
      (res.status >= 300 && res.status < 400)
    ) {
      await cancelResponseBody(res);
      throw new Error('Failed to fetch pack: HTTP redirects are not allowed.');
    }
    if (!res.ok) {
      await cancelResponseBody(res);
      throw new Error(`Failed to fetch pack: HTTP ${res.status}.`);
    }
    return await readBoundedResponseBuffer(res, MAX_FETCH_PACK_BYTES);
  }
  return toArrayBuffer(src);
}

export function toArrayBuffer(src: ArrayBufferLike | Uint8Array): ArrayBuffer {
  if (isTypedArrayWithTag(src, 'Uint8Array')) {
    const view = src as Uint8Array;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(view) as ArrayBufferLike)
      : view.buffer;
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(view))
      : view.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(view))
      : view.byteLength;
    if (isArrayBuffer(buffer)) {
      assertAttachedArrayBuffer(buffer, 'Expected non-detached ArrayBuffer.');
      if (
        buffer instanceof ArrayBuffer &&
        byteOffset === 0 &&
        byteLength === Number(arrayBufferByteLengthGetter?.call(buffer))
      ) {
        return buffer;
      }
      const copy = new Uint8Array(byteLength);
      copy.set(new Uint8Array(buffer, byteOffset, byteLength));
      return copy.buffer;
    }
    if (isSharedArrayBuffer(buffer)) {
      const copy = new Uint8Array(byteLength);
      copy.set(new Uint8Array(buffer, byteOffset, byteLength));
      return copy.buffer;
    }
    throw new TypeError('Expected pack bytes as Uint8Array or ArrayBuffer.');
  }
  if (isArrayBuffer(src)) {
    assertAttachedArrayBuffer(src, 'Expected non-detached ArrayBuffer.');
    if (src instanceof ArrayBuffer) {
      return src;
    }
    const crossRealm = src as ArrayBuffer;
    const byteLength = Number(arrayBufferByteLengthGetter?.call(crossRealm));
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(crossRealm));
    return copy.buffer;
  }
  if (isSharedArrayBuffer(src)) {
    const byteLength = Number(sharedArrayBufferByteLengthGetter?.call(src));
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(src));
    return copy.buffer;
  }
  throw new TypeError('Expected pack bytes as Uint8Array or ArrayBuffer.');
}
