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
const REQUIRED_SECTION_SET = new Set<string>(REQUIRED_SECTIONS);
const MAX_UINT32 = 0xffffffff;
const KNOWN_SECTIONS = new Set<string>([
  ...REQUIRED_SECTIONS,
  'semantic',
  'claims',
]);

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
  const enc = getTextEncoder();
  const manifest: PackManifestV4 = {
    version: 4,
    sources: docs.map((doc, i) => ({
      id: doc.id ?? `block-${i}`,
      digest: `sha256-${sha256Hex(enc.encode(doc.text))}`,
      mediaType: 'text/plain',
      ...(doc.namespace ? { namespace: doc.namespace } : {}),
      parserVersion: 'knolo-raw-v1',
      analyzerVersion: `${resolveAnalyzerProfile(pack.meta.analyzer?.id as any).id}@${analyzerProfileDigest(resolveAnalyzerProfile(pack.meta.analyzer?.id as any))}`,
      chunking: { strategy: 'document', version: '1' },
    })),
  };
  const sections: Section[] = [
    {
      name: 'metadata',
      schema: 1,
      encoding: 'json',
      required: true,
      capabilities: [],
      bytes: enc.encode(
        JSON.stringify({ ...pack.meta, version: 4, format: 'v4' })
      ),
    },
    {
      name: 'lexicon',
      schema: 1,
      encoding: 'json',
      required: true,
      capabilities: [],
      bytes: enc.encode(JSON.stringify([...pack.lexicon.entries()])),
    },
    {
      name: 'postings',
      schema: 1,
      encoding: 'raw',
      required: true,
      capabilities: [],
      bytes: u32Bytes(
        toOffsetLexicalPostings(pack.postings, {
          offsetBlockIds: (pack.meta.version ?? 1) >= 3,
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
          pack.blocks.map((text, i) => analyzeChunk(text, i, pack))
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
  if (pack.semantic) {
    sections.push({
      name: 'semantic',
      schema: 1,
      encoding: 'json',
      required: false,
      capabilities: ['semantic'],
      bytes: enc.encode(
        JSON.stringify({
          ...pack.semantic,
          vecs: Array.from(pack.semantic.vecs),
          scales: pack.semantic.scales
            ? Array.from(pack.semantic.scales)
            : undefined,
        })
      ),
    });
  }
  if (pack.claimGraph) {
    sections.push({
      name: 'claims',
      schema: 1,
      encoding: 'json',
      required: false,
      capabilities: ['claims'],
      bytes: enc.encode(JSON.stringify(pack.claimGraph)),
    });
  }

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
  if (!converged) {
    throw new Error('Failed to converge v4 pack header length.');
  }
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
  if (buf.byteLength < 8) return false;
  const bytes = new Uint8Array(buf, 0, 8);
  return String.fromCharCode(...bytes) === PACK_V4_MAGIC;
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
    try {
      return JSON.parse(decodeStrictUtf8(sections.get(name)!));
    } catch {
      throw new Error(`Invalid v4 ${name} section JSON.`);
    }
  };
  const meta = json('metadata');
  const entries = json('lexicon');
  const chunks = json('chunks');
  if (
    !isPlainObject(meta) ||
    !hasOwn(meta, 'version') ||
    meta.version !== 4 ||
    !Array.isArray(entries) ||
    !Array.isArray(chunks)
  ) {
    throw new Error('Invalid v4 required section schema.');
  }
  const postingsBytes = sections.get('postings')!;
  if (postingsBytes.byteLength % 4) {
    throw new Error('Invalid v4 postings section length.');
  }
  const postings = new Uint32Array(postingsBytes.byteLength / 4);
  const pdv = new DataView(
    postingsBytes.buffer,
    postingsBytes.byteOffset,
    postingsBytes.byteLength
  );
  for (let i = 0; i < postings.length; i++) {
    postings[i] = pdv.getUint32(i * 4, true);
  }
  const parsedChunks: PackChunk[] = [];
  const blocks: string[] = [];
  const headings: (string | null)[] = [];
  const docIds: (string | null)[] = [];
  const namespaces: (string | null)[] = [];
  const blockTokenLens: number[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    if (!hasOwn(chunks, i)) {
      throw new Error('Invalid v4 chunk or lexicon schema.');
    }
    const x = chunks[i];
    if (!isPlainObject(x) || !hasOwn(x, 'text') || typeof x.text !== 'string') {
      throw new Error('Invalid v4 chunk or lexicon schema.');
    }
    const heading = hasOwn(x, 'heading') ? x.heading : undefined;
    const docId = hasOwn(x, 'docId') ? x.docId : undefined;
    const namespace = hasOwn(x, 'namespace') ? x.namespace : undefined;
    const len = hasOwn(x, 'len') ? x.len : undefined;
    if (
      !isOptionalNullableString(heading) ||
      !isOptionalNullableString(docId) ||
      !isOptionalNullableString(namespace) ||
      (len !== undefined && !isNonNegativeSafeInt(len))
    ) {
      throw new Error('Invalid v4 chunk or lexicon schema.');
    }
    parsedChunks.push(x as PackChunk);
    blocks.push(x.text);
    headings.push((heading as string | null | undefined) ?? null);
    docIds.push((docId as string | null | undefined) ?? null);
    namespaces.push((namespace as string | null | undefined) ?? null);
    blockTokenLens.push((len as number | undefined) ?? 0);
  }
  const rawStats = hasOwn(meta, 'stats') ? meta.stats : undefined;
  const declaredBlocks =
    isPlainObject(rawStats) && hasOwn(rawStats, 'blocks')
      ? rawStats.blocks
      : undefined;
  if (
    !isNonNegativeSafeInt(declaredBlocks) ||
    blocks.length !== declaredBlocks
  ) {
    throw new Error('Invalid v4 chunk or lexicon schema.');
  }
  const lexicon = new Map<string, number>();
  const seenTermIds = new Set<number>();
  for (let i = 0; i < entries.length; i += 1) {
    if (!hasOwn(entries, i)) {
      throw new Error('Invalid v4 chunk or lexicon schema.');
    }
    const x = entries[i];
    if (
      !Array.isArray(x) ||
      x.length !== 2 ||
      !hasOwn(x, 0) ||
      !hasOwn(x, 1) ||
      typeof x[0] !== 'string' ||
      !isPositiveSafeInt(x[1]) ||
      x[1] > MAX_UINT32 ||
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
    if (!isPlainObject(value)) {
      throw new Error('Invalid v4 semantic section schema.');
    }
    const encoding = hasOwn(value, 'encoding') ? value.encoding : undefined;
    const modelId = hasOwn(value, 'modelId') ? value.modelId : undefined;
    const perVectorScale = hasOwn(value, 'perVectorScale')
      ? value.perVectorScale
      : undefined;
    const dims = hasOwn(value, 'dims') ? value.dims : undefined;
    const rawVecs = hasOwn(value, 'vecs') ? value.vecs : undefined;
    const rawScales = hasOwn(value, 'scales') ? value.scales : undefined;
    if (
      encoding !== 'int8_l2norm' ||
      (modelId !== undefined && typeof modelId !== 'string') ||
      (perVectorScale !== undefined && typeof perVectorScale !== 'boolean') ||
      !isPositiveSafeInt(dims) ||
      !Array.isArray(rawVecs)
    ) {
      throw new Error('Invalid v4 semantic section schema.');
    }
    const expectedVecLen = blocks.length * dims;
    if (
      !Number.isSafeInteger(expectedVecLen) ||
      rawVecs.length !== expectedVecLen ||
      !isValidIntArray(rawVecs, -128, 127)
    ) {
      throw new Error('Invalid v4 semantic section schema.');
    }
    if (rawScales !== undefined) {
      if (
        !Array.isArray(rawScales) ||
        rawScales.length !== blocks.length ||
        !isValidIntArray(rawScales, 0, 65535)
      ) {
        throw new Error('Invalid v4 semantic section schema.');
      }
    } else if (perVectorScale === true) {
      throw new Error('Invalid v4 semantic section schema.');
    }
    semantic = {
      version: 1,
      modelId: modelId ?? '',
      dims,
      encoding: 'int8_l2norm',
      perVectorScale: perVectorScale ?? false,
      vecs: Int8Array.from(rawVecs as number[]),
      scales:
        rawScales !== undefined
          ? Uint16Array.from(rawScales as number[])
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

function readVerifiedContainer(buf: ArrayBuffer): {
  version: number;
  flags: number;
  manifest: PackManifestV4;
  directory: DirectoryEntry[];
  sections: Map<string, Uint8Array>;
  manifestDigest: string;
  packDigest: string;
} {
  if (!isPackV4(buf)) throw new Error('Not a v4 pack.');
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
    !isPlainObject(manifest) ||
    !hasOwn(manifest, 'version') ||
    manifest.version !== 4 ||
    !hasOwn(manifest, 'sources') ||
    !Array.isArray(manifest.sources) ||
    !Array.isArray(directory) ||
    directory.length !== sectionCount
  ) {
    throw new Error('Invalid v4 pack manifest or section directory.');
  }
  const sections = new Map<string, Uint8Array>();
  const ranges: Array<{ start: number; end: number; name: string }> = [];
  for (let i = 0; i < directory.length; i += 1) {
    if (!hasOwn(directory, i)) {
      throw new Error('Invalid v4 section: .');
    }
    const entry = directory[i];
    if (!isPlainObject(entry)) {
      throw new Error('Invalid v4 section: .');
    }
    const name = hasOwn(entry, 'name') ? entry.name : undefined;
    const schema = hasOwn(entry, 'schema') ? entry.schema : undefined;
    const encoding = hasOwn(entry, 'encoding') ? entry.encoding : undefined;
    const required = hasOwn(entry, 'required') ? entry.required : undefined;
    const capabilities = hasOwn(entry, 'capabilities')
      ? entry.capabilities
      : undefined;
    const digest = hasOwn(entry, 'digest') ? entry.digest : undefined;
    const rawOffset = hasOwn(entry, 'offset') ? entry.offset : undefined;
    const rawLength = hasOwn(entry, 'length') ? entry.length : undefined;
    if (
      typeof name !== 'string' ||
      name.length === 0 ||
      !isPositiveSafeInt(schema) ||
      (encoding !== 'json' && encoding !== 'raw') ||
      typeof required !== 'boolean' ||
      !isStringArray(capabilities) ||
      typeof digest !== 'string' ||
      !isNonNegativeSafeInt(rawOffset) ||
      !isNonNegativeSafeInt(rawLength) ||
      rawOffset < headerLength ||
      rawOffset > buf.byteLength ||
      rawLength > MAX_SECTION ||
      rawLength > buf.byteLength - rawOffset ||
      sections.has(name) ||
      (REQUIRED_SECTION_SET.has(name) && !required)
    ) {
      throw new Error(
        `Invalid v4 section: ${typeof name === 'string' ? name : ''}.`
      );
    }
    if (required && !KNOWN_SECTIONS.has(name)) {
      throw new Error(`Unsupported required v4 section: ${name}.`);
    }
    const bytes = new Uint8Array(buf, rawOffset, rawLength);
    ranges.push({ start: rawOffset, end: rawOffset + rawLength, name });
    if (digest !== `sha256-${sha256Hex(bytes)}`) {
      throw new Error(`v4 section digest mismatch: ${name}.`);
    }
    sections.set(name, bytes);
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

type NodeUtilTypes = {
  isNativeError(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isAnyArrayBuffer(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      if (mod && mod.types && typeof mod.types.isNativeError === 'function') {
        return mod.types;
      }
    }
  } catch {
    // non-Node or older Node runtime; fall back to pure ECMAScript probes
  }
  return undefined;
})();

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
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
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const ABORT_SIGNAL_ABORTED =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const BLOB_SIZE =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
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
    value === ArrayBuffer.prototype ||
    (typeof SharedArrayBuffer === 'function' &&
      value === SharedArrayBuffer.prototype) ||
    value === DataView.prototype ||
    value === TYPED_ARRAY_PROTO ||
    (typeof URL === 'function' && value === URL.prototype) ||
    (typeof URLSearchParams === 'function' &&
      value === URLSearchParams.prototype) ||
    (typeof AbortSignal === 'function' && value === AbortSignal.prototype) ||
    (typeof AbortController === 'function' &&
      value === AbortController.prototype) ||
    (typeof Blob === 'function' && value === Blob.prototype) ||
    (typeof TextEncoder === 'function' && value === TextEncoder.prototype) ||
    (typeof TextDecoder === 'function' && value === TextDecoder.prototype)
  ) {
    return true;
  }
  try {
    if (ArrayBuffer.isView(value)) return true;
  } catch {
    return true;
  }
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (
      (value as Record<PropertyKey, unknown>)[Symbol.toStringTag] !== undefined
    ) {
      return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isPromise(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    if (MAP_SIZE) {
      try {
        REFLECT_APPLY(MAP_SIZE, value, []);
        return true;
      } catch {
        // not Map
      }
    }
    if (SET_SIZE) {
      try {
        REFLECT_APPLY(SET_SIZE, value, []);
        return true;
      } catch {
        // not Set
      }
    }
    try {
      REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not WeakMap
    }
    try {
      REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not WeakSet
    }
    try {
      const chained = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as
        Promise<unknown> | undefined;
      if (chained && typeof chained.catch === 'function') {
        chained.catch(NOOP);
      }
      return true;
    } catch {
      // not Promise
    }
    if (ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
        return true;
      } catch {
        // not ArrayBuffer
      }
    }
    if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
      try {
        REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
        return true;
      } catch {
        // not SharedArrayBuffer
      }
    }
    try {
      REFLECT_APPLY(SYMBOL_VALUE_OF, value, []);
      return true;
    } catch {
      // not boxed Symbol
    }
    if (BIGINT_VALUE_OF) {
      try {
        REFLECT_APPLY(BIGINT_VALUE_OF, value, []);
        return true;
      } catch {
        // not boxed BigInt
      }
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      // not WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not FinalizationRegistry
    }
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      // not URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {
      // not URLSearchParams
    }
  }
  if (ABORT_SIGNAL_ABORTED) {
    try {
      REFLECT_APPLY(ABORT_SIGNAL_ABORTED, value, []);
      return true;
    } catch {
      // not AbortSignal
    }
  }
  if (ABORT_CONTROLLER_SIGNAL) {
    try {
      REFLECT_APPLY(ABORT_CONTROLLER_SIGNAL, value, []);
      return true;
    } catch {
      // not AbortController
    }
  }
  if (BLOB_SIZE) {
    try {
      REFLECT_APPLY(BLOB_SIZE, value, []);
      return true;
    } catch {
      // not Blob
    }
  }
  if (TEXT_ENCODER_ENCODING) {
    try {
      REFLECT_APPLY(TEXT_ENCODER_ENCODING, value, []);
      return true;
    } catch {
      // not TextEncoder
    }
  }
  if (TEXT_DECODER_ENCODING) {
    try {
      REFLECT_APPLY(TEXT_DECODER_ENCODING, value, []);
      return true;
    } catch {
      // not TextDecoder
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  try {
    return REFLECT_APPLY(HAS_OWN, value, [key]);
  } catch {
    return false;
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

function isPositiveSafeInt(value: unknown): value is number {
  return isNonNegativeSafeInt(value) && value >= 1;
}

function isStringArray(value: unknown): value is string[] {
  try {
    if (!Array.isArray(value)) return false;
    const len = value.length;
    if (!isNonNegativeSafeInt(len)) return false;
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(value.length, len)) return false;
      if (!hasOwn(value, i) || typeof value[i] !== 'string') return false;
    }
    return Object.is(value.length, len);
  } catch {
    return false;
  }
}

function isValidIntArray(value: unknown[], min: number, max: number): boolean {
  try {
    const len = value.length;
    if (!isNonNegativeSafeInt(len)) return false;
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(value.length, len)) return false;
      if (!hasOwn(value, i)) return false;
      const item = value[i];
      if (
        typeof item !== 'number' ||
        !Number.isInteger(item) ||
        Object.is(item, -0) ||
        item < min ||
        item > max
      ) {
        return false;
      }
    }
    return Object.is(value.length, len);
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
