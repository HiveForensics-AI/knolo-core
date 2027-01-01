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
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value))
    return false;
  try {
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
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) return false;
  const sem = ownField(pack, 'semantic');
  if (!isPlainObject(sem)) return false;
  const dims = ownField(sem, 'dims');
  const vecs = ownField(sem, 'vecs');
  if (!isNonNegativeSafeInt(dims) || dims < 1) return false;
  if (!isTypedArrayWithTag(vecs, 'Int8Array')) return false;
  const view = vecs as Int8Array;
  if (isArrayBuffer(view.buffer) && !isAttachedArrayBuffer(view.buffer)) {
    return false;
  }
  if (view.length === 0 || view.length % dims !== 0) {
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
  if (
    isArrayBuffer(scaleView.buffer) &&
    !isAttachedArrayBuffer(scaleView.buffer)
  ) {
    return false;
  }
  return scaleView.length === view.length / dims;
}

const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ARRAY_BUFFER_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const BRAND_SENTINEL = {};
const BRAND_NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, BRAND_SENTINEL);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, BRAND_SENTINEL);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, BRAND_NOOP, BRAND_NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_BRAND) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_BRAND.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH_BRAND) {
    try {
      DATA_VIEW_BYTE_LENGTH_BRAND.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, BRAND_SENTINEL);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownField<T extends object, K extends keyof T>(
  value: T,
  key: K
): T[K] | undefined {
  return Object.prototype.hasOwnProperty.call(value, key)
    ? value[key]
    : undefined;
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
  if (
    !isPlainObject(opts) ||
    !Object.prototype.hasOwnProperty.call(opts, 'src')
  ) {
    throw new TypeError(
      'mountPack requires an options object with an own src property.'
    );
  }
  const buf = await resolveToBuffer(opts.src as MountOptions['src']);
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

async function resolveToBuffer(src: MountOptions['src']): Promise<ArrayBuffer> {
  if (typeof src === 'string') {
    if (
      !src.trim() ||
      src.includes('\0') ||
      /[\u0000-\u001f\u007f]/.test(src)
    ) {
      throw new TypeError(
        'mountPack({src}) URL must be a non-empty string without NUL or control characters.'
      );
    }
    let parsedUrl: URL | undefined;
    try {
      parsedUrl = new URL(src);
    } catch {
      parsedUrl = undefined;
    }
    if (parsedUrl) {
      if (
        parsedUrl.protocol === 'javascript:' ||
        parsedUrl.protocol === 'vbscript:' ||
        parsedUrl.protocol === 'file:'
      ) {
        throw new TypeError(
          `Unsupported mountPack URL protocol: ${parsedUrl.protocol}`
        );
      }
      if (parsedUrl.username || parsedUrl.password) {
        throw new TypeError(
          'mountPack URL must not include embedded credentials.'
        );
      }
    }
    let res: Response;
    try {
      res = await fetch(src);
    } catch {
      throw new Error(
        'mountPack({src: string}) expects a URL in React Native. For local files, load bytes in your app and pass Uint8Array/ArrayBuffer.'
      );
    }
    if (!res.ok) {
      throw new Error(`Failed to fetch pack: HTTP ${res.status}.`);
    }
    return await res.arrayBuffer();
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
