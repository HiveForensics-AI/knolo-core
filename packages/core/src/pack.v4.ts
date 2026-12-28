import { toOffsetLexicalPostings } from './compression/vqf1/lexical_postings.js';
import type { Pack, PackChunk } from './pack.runtime.js';
import type { BuildInputDoc } from './builder.js';
import { getTextDecoder, getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';
import { validateClaimGraph } from './graph/claim_graph.js';
import { analyzerProfileDigest, resolveAnalyzerProfile } from './analyzer.js';

export const PACK_V4_MAGIC = 'KNLOV4\0\0';
const DIGEST_FIELD = 80;
const FIXED_HEADER = 32 + DIGEST_FIELD * 2;
const MAX_SECTION = 512 * 1024 * 1024;
// The header repeats the manifest section, which has one entry per source.
const MAX_HEADER = MAX_SECTION;
const REQUIRED_SECTIONS = [
  'metadata',
  'lexicon',
  'postings',
  'chunks',
  'manifest',
] as const;
const KNOWN_SECTIONS = new Set<string>([
  ...REQUIRED_SECTIONS,
  'semantic',
  'claims',
]);

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const ARRAY_BUFFER_SLICE = ArrayBuffer.prototype.slice;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const MAP_ENTRIES = Map.prototype.entries;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function ownField(obj: object, key: PropertyKey): unknown {
  return hasOwn(obj, key)
    ? (obj as Record<PropertyKey, unknown>)[key]
    : undefined;
}

function hasInternalSlot(
  fn: ((...args: never[]) => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    REFLECT_APPLY(fn, value, []);
    return true;
  } catch {
    return false;
  }
}

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  return Boolean(
    value &&
    typeof value === 'object' &&
    hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)
  );
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  return Boolean(
    value &&
    typeof value === 'object' &&
    hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)
  );
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED)
    return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
  try {
    REFLECT_APPLY(ARRAY_BUFFER_SLICE, buffer, [0, 0]);
    return false;
  } catch {
    return true;
  }
}

function bufferByteLength(buf: unknown): number | null {
  if (isRealArrayBuffer(buf)) {
    if (isDetachedArrayBuffer(buf)) return null;
    return Number(REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH!, buf, []));
  }
  if (isRealSharedArrayBuffer(buf)) {
    return Number(REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH!, buf, []));
  }
  return null;
}

function copyPackArrayBuffer(buf: unknown): ArrayBuffer | null {
  const len = bufferByteLength(buf);
  if (len === null) return null;
  try {
    const out = new Uint8Array(len);
    out.set(new Uint8Array(buf as ArrayBufferLike, 0, len));
    return out.buffer;
  } catch {
    return null;
  }
}

function copyTypedArrayBytes<T extends ArrayBufferView>(
  value: unknown,
  expectedTag: 'Uint32Array' | 'Int8Array' | 'Uint16Array',
  ctor: { new (buffer: ArrayBuffer): T },
  bytesPerElement: number
): T | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value))
    return null;
  try {
    if (
      !TYPED_ARRAY_TAG ||
      REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== expectedTag
    )
      return null;
    const buffer = TYPED_ARRAY_BUFFER
      ? (REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
      : value.buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []))
      : value.byteLength;
    if (byteLength % bytesPerElement !== 0) return null;
    const bytes = new Uint8Array(byteLength);
    bytes.set(new Uint8Array(buffer, byteOffset, byteLength));
    return new ctor(bytes.buffer);
  } catch {
    return null;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(MAP_SIZE, value)) return true;
  if (hasInternalSlot(SET_SIZE, value)) return true;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return true;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return true;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return true;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return true;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return true;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return true;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return true;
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
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  try {
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]')
      return true;
  } catch {
    return true;
  }
  return false;
}

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || typeof cur !== 'object') continue;
    if (seen.has(cur)) continue;
    seen.add(cur);
    if (Array.isArray(cur)) {
      for (let i = 0; i < cur.length; i++) stack.push(cur[i]);
      continue;
    }
    if (hasOwn(cur, '__proto__')) return true;
    for (const key of Object.keys(cur)) {
      stack.push((cur as Record<string, unknown>)[key]);
    }
  }
  return false;
}

function snapshotDenseArray<T>(value: unknown, errMessage: string): T[] {
  if (!Array.isArray(value)) throw new Error(errMessage);
  const len = value.length;
  if (!Number.isSafeInteger(len) || len < 0) throw new Error(errMessage);
  const out: T[] = [];
  for (let i = 0; i < len; i++) {
    if (!hasOwn(value, i)) throw new Error(errMessage);
    out.push(value[i] as T);
  }
  return out;
}

function snapshotOptionalNullableStringArray(
  value: unknown,
  errMessage: string
): (string | null)[] | undefined {
  if (value === undefined) return undefined;
  const items = snapshotDenseArray<unknown>(value, errMessage);
  for (const item of items) {
    if (item !== null && typeof item !== 'string') throw new Error(errMessage);
  }
  return items as (string | null)[];
}

function snapshotLexicon(value: unknown): Map<string, number> {
  if (
    !value ||
    typeof value !== 'object' ||
    !hasInternalSlot(MAP_SIZE, value)
  ) {
    throw new Error('Malformed v4 pack lexicon.');
  }
  const out = new Map<string, number>();
  for (const [term, termId] of REFLECT_APPLY(
    MAP_ENTRIES,
    value,
    []
  ) as Iterable<[unknown, unknown]>) {
    if (
      typeof term !== 'string' ||
      typeof termId !== 'number' ||
      !Number.isSafeInteger(termId) ||
      termId < 1
    ) {
      throw new Error('Malformed v4 pack lexicon.');
    }
    out.set(term, termId);
  }
  return out;
}

type Section = {
  name: string;
  schema: number;
  encoding: 'json' | 'raw';
  required: boolean;
  capabilities: string[];
  bytes: Uint8Array;
};
type DirectoryEntry = Omit<Section, 'bytes'> & {
  offset: number;
  length: number;
  digest: string;
};

export type PackManifestV4 = {
  version: 4;
  sources: Array<{
    id: string;
    digest: string;
    mediaType: string;
    namespace?: string;
    parserVersion: string;
    analyzerVersion: string;
    chunking: { strategy: string; version: string };
  }>;
};

export function serializePackV4(pack: Pack, docs: BuildInputDoc[]): Uint8Array {
  if (!isPlainObject(pack)) throw new Error('Malformed v4 pack.');
  const rawDocs = snapshotDenseArray<unknown>(docs, 'Malformed v4 pack docs.');
  const rawMeta = ownField(pack, 'meta');
  if (!isPlainObject(rawMeta)) throw new Error('Malformed v4 pack metadata.');
  const metaSnapshot: Record<string, unknown> = {};
  for (const key of Object.keys(rawMeta)) {
    metaSnapshot[key] = (rawMeta as Record<string, unknown>)[key];
  }
  const rawAnalyzer = ownField(metaSnapshot, 'analyzer');
  let analyzerId: unknown;
  if (rawAnalyzer !== undefined) {
    if (!isPlainObject(rawAnalyzer))
      throw new Error('Malformed v4 pack analyzer.');
    analyzerId = ownField(rawAnalyzer, 'id');
  }
  const profile = resolveAnalyzerProfile(analyzerId as any);
  const analyzerVersion = `${profile.id}@${analyzerProfileDigest(profile)}`;

  const lexicon = snapshotLexicon(ownField(pack, 'lexicon'));
  const postings = copyTypedArrayBytes(
    ownField(pack, 'postings'),
    'Uint32Array',
    Uint32Array,
    4
  );
  if (!postings) throw new Error('Malformed v4 pack postings.');
  const blocks = snapshotDenseArray<unknown>(
    ownField(pack, 'blocks'),
    'Malformed v4 pack blocks.'
  );
  for (const block of blocks) {
    if (typeof block !== 'string') throw new Error('Malformed v4 pack blocks.');
  }
  const headings = snapshotOptionalNullableStringArray(
    ownField(pack, 'headings'),
    'Malformed v4 pack headings.'
  );
  const docIds = snapshotOptionalNullableStringArray(
    ownField(pack, 'docIds'),
    'Malformed v4 pack docIds.'
  );
  const namespaces = snapshotOptionalNullableStringArray(
    ownField(pack, 'namespaces'),
    'Malformed v4 pack namespaces.'
  );
  const rawBlockTokenLens = ownField(pack, 'blockTokenLens');
  let blockTokenLens: number[] | undefined;
  if (rawBlockTokenLens !== undefined) {
    const items = snapshotDenseArray<unknown>(
      rawBlockTokenLens,
      'Malformed v4 pack blockTokenLens.'
    );
    for (const item of items) {
      if (
        typeof item !== 'number' ||
        !Number.isSafeInteger(item) ||
        item < 0 ||
        Object.is(item, -0)
      ) {
        throw new Error('Malformed v4 pack blockTokenLens.');
      }
    }
    blockTokenLens = items as number[];
  }
  const rawSemantic = ownField(pack, 'semantic');
  let semanticSnapshot: Pack['semantic'];
  if (rawSemantic !== undefined) {
    if (!isPlainObject(rawSemantic))
      throw new Error('Malformed v4 pack semantic sidecar.');
    const vecs = copyTypedArrayBytes(
      ownField(rawSemantic, 'vecs'),
      'Int8Array',
      Int8Array,
      1
    );
    if (!vecs) throw new Error('Malformed v4 pack semantic vectors.');
    const rawScales = ownField(rawSemantic, 'scales');
    const scales =
      rawScales === undefined
        ? undefined
        : copyTypedArrayBytes(rawScales, 'Uint16Array', Uint16Array, 2);
    if (rawScales !== undefined && !scales)
      throw new Error('Malformed v4 pack semantic scales.');
    const modelId = ownField(rawSemantic, 'modelId');
    const dims = ownField(rawSemantic, 'dims');
    const encoding = ownField(rawSemantic, 'encoding');
    const perVectorScale = ownField(rawSemantic, 'perVectorScale');
    if (
      typeof modelId !== 'string' ||
      typeof dims !== 'number' ||
      !Number.isSafeInteger(dims) ||
      dims < 1 ||
      encoding !== 'int8_l2norm' ||
      typeof perVectorScale !== 'boolean'
    ) {
      throw new Error('Malformed v4 pack semantic sidecar.');
    }
    semanticSnapshot = {
      version: 1,
      modelId,
      dims,
      encoding: 'int8_l2norm',
      perVectorScale,
      vecs,
      scales: scales ?? undefined,
    };
  }
  const rawClaimGraph = ownField(pack, 'claimGraph');
  const packSnapshot: Pack = {
    meta: metaSnapshot as Pack['meta'],
    lexicon,
    postings,
    blocks: blocks as string[],
    headings,
    docIds,
    namespaces,
    blockTokenLens,
    semantic: semanticSnapshot,
    claimGraph: rawClaimGraph as Pack['claimGraph'],
  };

  const enc = getTextEncoder();
  const manifestSources: PackManifestV4['sources'] = [];
  for (let i = 0; i < rawDocs.length; i++) {
    const doc = rawDocs[i];
    if (!isPlainObject(doc)) throw new Error('Malformed v4 pack doc.');
    const text = ownField(doc, 'text');
    if (typeof text !== 'string')
      throw new Error('Malformed v4 pack doc text.');
    const id = ownField(doc, 'id');
    if (id !== undefined && typeof id !== 'string')
      throw new Error('Malformed v4 pack doc id.');
    const namespace = ownField(doc, 'namespace');
    if (namespace !== undefined && typeof namespace !== 'string')
      throw new Error('Malformed v4 pack doc namespace.');
    manifestSources.push({
      id: id ?? `block-${i}`,
      digest: `sha256-${sha256Hex(enc.encode(text))}`,
      mediaType: 'text/plain',
      ...(namespace ? { namespace } : {}),
      parserVersion: 'knolo-raw-v1',
      analyzerVersion,
      chunking: { strategy: 'document', version: '1' },
    });
  }
  const manifest: PackManifestV4 = { version: 4, sources: manifestSources };
  const sections: Section[] = [
    {
      name: 'metadata',
      schema: 1,
      encoding: 'json',
      required: true,
      capabilities: [],
      bytes: enc.encode(
        JSON.stringify({ ...packSnapshot.meta, version: 4, format: 'v4' })
      ),
    },
    {
      name: 'lexicon',
      schema: 1,
      encoding: 'json',
      required: true,
      capabilities: [],
      bytes: enc.encode(JSON.stringify([...packSnapshot.lexicon.entries()])),
    },
    {
      name: 'postings',
      schema: 1,
      encoding: 'raw',
      required: true,
      capabilities: [],
      bytes: u32Bytes(
        toOffsetLexicalPostings(packSnapshot.postings, {
          offsetBlockIds: (packSnapshot.meta.version ?? 1) >= 3,
        })
      ),
    },
    {
      name: 'chunks',
      schema: 1,
      encoding: 'json',
      required: true,
      capabilities: [],
      bytes: enc.encode(
        JSON.stringify(
          packSnapshot.blocks.map((text, i) =>
            analyzeChunk(text, i, packSnapshot)
          )
        )
      ),
    },
    {
      name: 'manifest',
      schema: 1,
      encoding: 'json',
      required: true,
      capabilities: [],
      bytes: enc.encode(JSON.stringify(manifest)),
    },
  ];
  if (packSnapshot.semantic) {
    sections.push({
      name: 'semantic',
      schema: 1,
      encoding: 'json',
      required: false,
      capabilities: ['semantic'],
      bytes: enc.encode(
        JSON.stringify({
          ...packSnapshot.semantic,
          vecs: Array.from(packSnapshot.semantic.vecs),
          scales: packSnapshot.semantic.scales
            ? Array.from(packSnapshot.semantic.scales)
            : undefined,
        })
      ),
    });
  }
  if (packSnapshot.claimGraph)
    sections.push({
      name: 'claims',
      schema: 1,
      encoding: 'json',
      required: false,
      capabilities: ['claims'],
      bytes: enc.encode(JSON.stringify(packSnapshot.claimGraph)),
    });

  const manifestBytes = sections.find((s) => s.name === 'manifest')!.bytes;
  const manifestDigest = `sha256-${sha256Hex(manifestBytes)}`;
  let directory: DirectoryEntry[] = [];
  let dirBytes: Uint8Array = new Uint8Array(0);
  let headerLength = FIXED_HEADER;
  let converged = false;
  const maxAttempts = sections.length + 8;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let offset = headerLength;
    directory = sections.map((s) => {
      const entry = {
        name: s.name,
        schema: s.schema,
        encoding: s.encoding,
        required: s.required,
        capabilities: s.capabilities,
        offset,
        length: s.bytes.byteLength,
        digest: `sha256-${sha256Hex(s.bytes)}`,
      };
      offset += s.bytes.byteLength;
      return entry;
    });
    dirBytes = enc.encode(JSON.stringify(directory));
    const next = FIXED_HEADER + manifestBytes.byteLength + dirBytes.byteLength;
    if (next === headerLength) {
      converged = true;
      break;
    }
    headerLength = next;
  }
  if (!converged) throw new Error('Failed to converge v4 pack header length.');
  const sectionBytes = sections.reduce((n, s) => n + s.bytes.byteLength, 0);
  const total = headerLength + sectionBytes;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) out[i] = PACK_V4_MAGIC.charCodeAt(i);
  dv.setUint16(8, 4, true);
  dv.setUint16(10, 0, true);
  dv.setUint32(12, headerLength, true);
  dv.setUint32(16, sections.length, true);
  dv.setUint32(20, manifestBytes.byteLength, true);
  dv.setUint32(24, dirBytes.byteLength, true);
  dv.setUint32(28, 0, true);
  let at = FIXED_HEADER;
  out.set(manifestBytes, at);
  at += manifestBytes.byteLength;
  out.set(dirBytes, at);
  at += dirBytes.byteLength;
  for (const section of sections) {
    out.set(section.bytes, at);
    at += section.bytes.byteLength;
  }
  const packDigest = `sha256-${sha256Hex(out.slice(headerLength))}`;
  writeAscii(out, 32, manifestDigest, DIGEST_FIELD);
  writeAscii(out, 32 + DIGEST_FIELD, packDigest, DIGEST_FIELD);
  return out;
}

export function isPackV4(buf: ArrayBuffer): boolean {
  const len = bufferByteLength(buf);
  if (len === null || len < 8) return false;
  try {
    const bytes = new Uint8Array(buf as ArrayBufferLike, 0, 8);
    return String.fromCharCode(...bytes) === PACK_V4_MAGIC;
  } catch {
    return false;
  }
}

export function inspectPackV4(buf: ArrayBuffer): {
  format: 4;
  version: number;
  flags: number;
  sections: Array<{
    name: string;
    schema: number;
    encoding: string;
    required: boolean;
    offset: number;
    length: number;
    digest: string;
  }>;
  manifest: PackManifestV4;
  manifestDigest: string;
  packDigest: string;
} {
  const container = readVerifiedContainer(buf);
  return {
    format: 4,
    version: container.version,
    flags: container.flags,
    sections: container.directory,
    manifest: container.manifest,
    manifestDigest: container.manifestDigest,
    packDigest: container.packDigest,
  };
}

export function parsePackV4(buf: ArrayBuffer): Pack {
  const {
    sections,
    manifestDigest,
    packDigest: storedPackDigest,
  } = readVerifiedContainer(buf);
  const json = (name: string) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(decodeStrictUtf8(sections.get(name)!));
    } catch {
      throw new Error(`Invalid v4 ${name} section JSON.`);
    }
    if (name === 'metadata') {
      if (isPlainObject(parsed)) {
        if (hasOwn(parsed, '__proto__')) {
          throw new Error(`Invalid v4 ${name} section JSON.`);
        }
        for (const key of Object.keys(parsed)) {
          if (
            key !== 'agents' &&
            hasOwnProtoKey((parsed as Record<string, unknown>)[key])
          ) {
            throw new Error(`Invalid v4 ${name} section JSON.`);
          }
        }
      } else if (hasOwnProtoKey(parsed)) {
        throw new Error(`Invalid v4 ${name} section JSON.`);
      }
    } else if (hasOwnProtoKey(parsed)) {
      throw new Error(`Invalid v4 ${name} section JSON.`);
    }
    return parsed;
  };
  const meta = json('metadata');
  const entries = json('lexicon');
  const chunks = json('chunks');
  if (
    !isPlainObject(meta) ||
    meta.version !== 4 ||
    !Array.isArray(entries) ||
    !Array.isArray(chunks)
  ) {
    throw new Error('Invalid v4 required section schema.');
  }
  const postingsBytes = sections.get('postings')!;
  if (postingsBytes.byteLength % 4)
    throw new Error('Invalid v4 postings section length.');
  const postings = new Uint32Array(postingsBytes.byteLength / 4);
  const pdv = new DataView(
    postingsBytes.buffer,
    postingsBytes.byteOffset,
    postingsBytes.byteLength
  );
  for (let i = 0; i < postings.length; i++)
    postings[i] = pdv.getUint32(i * 4, true);
  if (
    chunks.some(
      (x: unknown) =>
        !isPlainObject(x) ||
        typeof x.text !== 'string' ||
        !isOptionalNullableString(x.heading) ||
        !isOptionalNullableString(x.docId) ||
        !isOptionalNullableString(x.namespace) ||
        (x.len !== undefined &&
          (typeof x.len !== 'number' ||
            !Number.isSafeInteger(x.len) ||
            x.len < 0 ||
            Object.is(x.len, -0)))
    )
  ) {
    throw new Error('Invalid v4 chunk or lexicon schema.');
  }
  const parsedChunks = chunks as PackChunk[];
  const blocks = parsedChunks.map((x) => x.text);
  const headings = parsedChunks.map((x) => x.heading ?? null);
  const docIds = parsedChunks.map((x) => x.docId ?? null);
  const namespaces = parsedChunks.map((x) => x.namespace ?? null);
  const blockTokenLens = parsedChunks.map((x) => x.len ?? 0);
  if (
    blocks.length !== (meta.stats as { blocks?: unknown } | undefined)?.blocks
  ) {
    throw new Error('Invalid v4 chunk or lexicon schema.');
  }
  const lexicon = new Map<string, number>();
  const seenTermIds = new Set<number>();
  for (const x of entries) {
    if (
      !Array.isArray(x) ||
      x.length !== 2 ||
      typeof x[0] !== 'string' ||
      typeof x[1] !== 'number' ||
      !Number.isSafeInteger(x[1]) ||
      x[1] < 1 ||
      lexicon.has(x[0]) ||
      seenTermIds.has(x[1])
    ) {
      throw new Error('Invalid v4 chunk or lexicon schema.');
    }
    lexicon.set(x[0], x[1]);
    seenTermIds.add(x[1]);
  }
  let semantic: Pack['semantic'];
  if (sections.has('semantic')) {
    const value = json('semantic');
    if (
      !isPlainObject(value) ||
      value.encoding !== 'int8_l2norm' ||
      (value.modelId !== undefined && typeof value.modelId !== 'string') ||
      (value.perVectorScale !== undefined &&
        typeof value.perVectorScale !== 'boolean') ||
      !Array.isArray(value.vecs) ||
      !Number.isSafeInteger(value.dims) ||
      Object.is(value.dims, -0) ||
      (value.dims as number) < 1 ||
      value.vecs.length !== blocks.length * (value.dims as number) ||
      value.vecs.some(
        (v: unknown) =>
          typeof v !== 'number' ||
          !Number.isInteger(v) ||
          Object.is(v, -0) ||
          v < -128 ||
          v > 127
      ) ||
      (value.scales !== undefined &&
        (!Array.isArray(value.scales) ||
          value.scales.length !== blocks.length ||
          value.scales.some(
            (v: unknown) =>
              typeof v !== 'number' ||
              !Number.isInteger(v) ||
              Object.is(v, -0) ||
              v < 0 ||
              v > 65535
          )))
    ) {
      throw new Error('Invalid v4 semantic section schema.');
    }
    semantic = {
      version: 1,
      modelId: value.modelId ?? '',
      dims: value.dims as number,
      encoding: 'int8_l2norm',
      perVectorScale: value.perVectorScale ?? false,
      vecs: Int8Array.from(value.vecs as number[]),
      scales: Array.isArray(value.scales)
        ? Uint16Array.from(value.scales as number[])
        : undefined,
    };
  }
  let claimGraph: Pack['claimGraph'];
  if (sections.has('claims')) {
    const validated = validateClaimGraph(json('claims'));
    if (!validated) throw new Error('Invalid v4 claims section schema.');
    claimGraph = validated;
  }
  meta.manifestDigest = manifestDigest;
  meta.packDigest = storedPackDigest;
  return {
    meta: meta as Pack['meta'],
    lexicon,
    postings,
    blocks,
    headings,
    docIds,
    namespaces,
    blockTokenLens,
    chunks: parsedChunks,
    semantic,
    claimGraph,
  };
}

function readVerifiedContainer(inputBuf: ArrayBuffer): {
  version: number;
  flags: number;
  manifest: PackManifestV4;
  directory: DirectoryEntry[];
  sections: Map<string, Uint8Array>;
  manifestDigest: string;
  packDigest: string;
} {
  const buf = copyPackArrayBuffer(inputBuf);
  if (!buf || !isPackV4(buf)) throw new Error('Not a v4 pack.');
  if (buf.byteLength < FIXED_HEADER) throw new Error('Invalid v4 pack header.');
  const dv = new DataView(buf);
  const version = dv.getUint16(8, true);
  const flags = dv.getUint16(10, true);
  if (version !== 4) throw new Error('Unsupported pack format version.');
  const headerLength = dv.getUint32(12, true);
  const sectionCount = dv.getUint32(16, true);
  const manifestLength = dv.getUint32(20, true);
  const directoryLength = dv.getUint32(24, true);
  if (
    headerLength < FIXED_HEADER ||
    headerLength > MAX_HEADER ||
    sectionCount < 1 ||
    sectionCount > 1024 ||
    manifestLength > headerLength ||
    directoryLength > headerLength
  ) {
    throw new Error('Invalid v4 pack header.');
  }
  const manifestStart = FIXED_HEADER;
  const dirStart = manifestStart + manifestLength;
  if (
    dirStart + directoryLength !== headerLength ||
    headerLength > buf.byteLength
  ) {
    throw new Error('Invalid v4 pack header length.');
  }
  const raw = new Uint8Array(buf);
  const headerManifestBytes = new Uint8Array(
    buf,
    manifestStart,
    manifestLength
  );
  const manifestDigest = readAscii(raw, 32, DIGEST_FIELD);
  if (manifestDigest !== `sha256-${sha256Hex(headerManifestBytes)}`) {
    throw new Error('v4 manifest digest mismatch.');
  }
  let manifest: unknown;
  let directory: unknown;
  try {
    manifest = JSON.parse(decodeStrictUtf8(headerManifestBytes));
    directory = JSON.parse(
      decodeStrictUtf8(new Uint8Array(buf, dirStart, directoryLength))
    );
  } catch {
    throw new Error('Invalid v4 pack manifest or section directory.');
  }
  if (
    hasOwnProtoKey(manifest) ||
    hasOwnProtoKey(directory) ||
    !isPlainObject(manifest) ||
    manifest.version !== 4 ||
    !Array.isArray(manifest.sources) ||
    !Array.isArray(directory) ||
    directory.length !== sectionCount
  ) {
    throw new Error('Invalid v4 pack manifest or section directory.');
  }
  const sections = new Map<string, Uint8Array>();
  const ranges: Array<{ start: number; end: number; name: string }> = [];
  for (const entry of directory) {
    if (
      !isPlainObject(entry) ||
      typeof entry.name !== 'string' ||
      entry.name.length === 0 ||
      typeof entry.required !== 'boolean' ||
      typeof entry.digest !== 'string' ||
      !Number.isSafeInteger(entry.offset) ||
      !Number.isSafeInteger(entry.length) ||
      Object.is(entry.offset, -0) ||
      Object.is(entry.length, -0) ||
      (entry.offset as number) < headerLength ||
      (entry.offset as number) > buf.byteLength ||
      (entry.length as number) < 0 ||
      (entry.length as number) > MAX_SECTION ||
      (entry.length as number) > buf.byteLength - (entry.offset as number) ||
      sections.has(entry.name)
    ) {
      throw new Error(
        `Invalid v4 section: ${String(isPlainObject(entry) ? (entry.name ?? '') : '')}.`
      );
    }
    if (entry.required && !KNOWN_SECTIONS.has(entry.name)) {
      throw new Error(`Unsupported required v4 section: ${entry.name}.`);
    }
    const offset = entry.offset as number;
    const length = entry.length as number;
    const bytes = new Uint8Array(buf, offset, length);
    ranges.push({ start: offset, end: offset + length, name: entry.name });
    if (entry.digest !== `sha256-${sha256Hex(bytes)}`) {
      throw new Error(`v4 section digest mismatch: ${entry.name}.`);
    }
    sections.set(entry.name, bytes);
  }
  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start < ranges[i - 1].end) {
      throw new Error(
        `Overlapping v4 sections: ${ranges[i - 1].name} and ${ranges[i].name}.`
      );
    }
  }
  const storedPackDigest = readAscii(raw, 32 + DIGEST_FIELD, DIGEST_FIELD);
  const sectionEnd = ranges.reduce(
    (end, range) => Math.max(end, range.end),
    headerLength
  );
  if (
    storedPackDigest !==
    `sha256-${sha256Hex(new Uint8Array(buf, headerLength, sectionEnd - headerLength))}`
  ) {
    throw new Error('v4 pack digest mismatch.');
  }
  for (const required of REQUIRED_SECTIONS) {
    if (!sections.has(required)) {
      throw new Error(`Missing required v4 section: ${required}.`);
    }
  }
  if (!bytesEqual(sections.get('manifest')!, headerManifestBytes)) {
    throw new Error('v4 manifest section mismatch.');
  }
  return {
    version,
    flags,
    manifest: manifest as PackManifestV4,
    directory: directory as DirectoryEntry[],
    sections,
    manifestDigest,
    packDigest: storedPackDigest,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !isBuiltInExotic(value);
  } catch {
    return false;
  }
}

function isOptionalNullableString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

const STRICT_UTF8_DECODER =
  typeof TextDecoder !== 'undefined'
    ? new TextDecoder('utf-8', { fatal: true })
    : undefined;

function decodeStrictUtf8(bytes: Uint8Array): string {
  return STRICT_UTF8_DECODER
    ? STRICT_UTF8_DECODER.decode(bytes)
    : getTextDecoder().decode(bytes);
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function u32Bytes(values: Uint32Array): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) dv.setUint32(i * 4, values[i], true);
  return out;
}
function writeAscii(
  out: Uint8Array,
  offset: number,
  value: string,
  length: number
): void {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length > length) throw new Error('Digest exceeds v4 header field.');
  out.set(bytes, offset);
}
function readAscii(out: Uint8Array, offset: number, length: number): string {
  return new TextDecoder('utf-8', { fatal: true })
    .decode(out.slice(offset, offset + length))
    .replace(/\0+$/, '');
}

function analyzeChunk(text: string, id: number, pack: Pack): PackChunk {
  const lines = text.split(/\r?\n/);
  const codeSymbols = [
    ...text.matchAll(
      /\b(?:class|interface|function|const|let|var|def|fn)\s+([A-Za-z_$][\w$]*)/g
    ),
  ].map((m) => m[1]);
  const paths = [
    ...text.matchAll(/(?:^|[\s"'`])((?:\.\.?\/|[A-Za-z]:[\\/])[\w./\\-]+)/g),
  ].map((m) => m[1]);
  const tableLines = lines.filter((line) => /^\s*\|.*\|\s*$/.test(line));
  const tableHeaders = tableLines[0]
    ? tableLines[0]
        .split('|')
        .map((x) => x.trim())
        .filter(Boolean)
    : [];
  const kind: PackChunk['kind'] =
    codeSymbols.length || /```/.test(text)
      ? 'code'
      : tableLines.length > 1
        ? 'table'
        : /^\s*#/.test(text)
          ? 'markdown'
          : 'document';
  return {
    id,
    text,
    displayText: text,
    fieldedText: [pack.headings?.[id] ?? '', text, ...codeSymbols, ...paths]
      .filter(Boolean)
      .join(' '),
    heading: pack.headings?.[id] ?? null,
    docId: pack.docIds?.[id] ?? null,
    namespace: pack.namespaces?.[id] ?? null,
    len: pack.blockTokenLens?.[id] ?? 0,
    span: { start: 0, end: text.length, lineStart: 1, lineEnd: lines.length },
    kind,
    codeSymbols: [...new Set(codeSymbols)].sort(),
    paths: [...new Set(paths)].sort(),
    tableHeaders,
  };
}
