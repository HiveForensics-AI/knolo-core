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
const REQUIRED_SECTIONS = ['metadata', 'lexicon', 'postings', 'chunks', 'manifest'] as const;
const KNOWN_SECTIONS = new Set<string>([...REQUIRED_SECTIONS, 'semantic', 'claims']);

type Section = { name: string; schema: number; encoding: 'json' | 'raw'; required: boolean; capabilities: string[]; bytes: Uint8Array };
type DirectoryEntry = Omit<Section, 'bytes'> & { offset: number; length: number; digest: string };

export type PackManifestV4 = {
  version: 4;
  sources: Array<{ id: string; digest: string; mediaType: string; namespace?: string; parserVersion: string; analyzerVersion: string; chunking: { strategy: string; version: string } }>;
};

export function serializePackV4(pack: Pack, docs: BuildInputDoc[]): Uint8Array {
  const enc = getTextEncoder();
  const manifest: PackManifestV4 = { version: 4, sources: docs.map((doc, i) => ({
    id: doc.id ?? `block-${i}`,
    digest: `sha256-${sha256Hex(enc.encode(doc.text))}`,
    mediaType: 'text/plain',
    ...(doc.namespace ? { namespace: doc.namespace } : {}),
    parserVersion: 'knolo-raw-v1', analyzerVersion: `${resolveAnalyzerProfile(pack.meta.analyzer?.id as any).id}@${analyzerProfileDigest(resolveAnalyzerProfile(pack.meta.analyzer?.id as any))}`,
    chunking: { strategy: 'document', version: '1' },
  })) };
  const sections: Section[] = [
    { name: 'metadata', schema: 1, encoding: 'json', required: true, capabilities: [], bytes: enc.encode(JSON.stringify({ ...pack.meta, version: 4, format: 'v4' })) },
    { name: 'lexicon', schema: 1, encoding: 'json', required: true, capabilities: [], bytes: enc.encode(JSON.stringify([...pack.lexicon.entries()])) },
    { name: 'postings', schema: 1, encoding: 'raw', required: true, capabilities: [], bytes: u32Bytes(toOffsetLexicalPostings(pack.postings, { offsetBlockIds: (pack.meta.version ?? 1) >= 3 })) },
    { name: 'chunks', schema: 1, encoding: 'json', required: true, capabilities: [], bytes: enc.encode(JSON.stringify(pack.blocks.map((text, i) => analyzeChunk(text, i, pack)))) },
    { name: 'manifest', schema: 1, encoding: 'json', required: true, capabilities: [], bytes: enc.encode(JSON.stringify(manifest)) },
  ];
  if (pack.semantic) {
    sections.push({ name: 'semantic', schema: 1, encoding: 'json', required: false, capabilities: ['semantic'], bytes: enc.encode(JSON.stringify({ ...pack.semantic, vecs: Array.from(pack.semantic.vecs), scales: pack.semantic.scales ? Array.from(pack.semantic.scales) : undefined })) });
  }
  if (pack.claimGraph) sections.push({ name: 'claims', schema: 1, encoding: 'json', required: false, capabilities: ['claims'], bytes: enc.encode(JSON.stringify(pack.claimGraph)) });

  const manifestBytes = sections.find((s) => s.name === 'manifest')!.bytes;
  const manifestDigest = `sha256-${sha256Hex(manifestBytes)}`;
  let directory: DirectoryEntry[] = [];
  let dirBytes: Uint8Array = new Uint8Array(0);
  let headerLength = FIXED_HEADER;
  let converged = false;
  const maxAttempts = sections.length + 8;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let offset = headerLength;
    directory = sections.map((s) => { const entry = { name: s.name, schema: s.schema, encoding: s.encoding, required: s.required, capabilities: s.capabilities, offset, length: s.bytes.byteLength, digest: `sha256-${sha256Hex(s.bytes)}` }; offset += s.bytes.byteLength; return entry; });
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
  dv.setUint16(8, 4, true); dv.setUint16(10, 0, true); dv.setUint32(12, headerLength, true);
  dv.setUint32(16, sections.length, true); dv.setUint32(20, manifestBytes.byteLength, true); dv.setUint32(24, dirBytes.byteLength, true); dv.setUint32(28, 0, true);
  let at = FIXED_HEADER; out.set(manifestBytes, at); at += manifestBytes.byteLength; out.set(dirBytes, at); at += dirBytes.byteLength;
  for (const section of sections) { out.set(section.bytes, at); at += section.bytes.byteLength; }
  const packDigest = `sha256-${sha256Hex(out.slice(headerLength))}`;
  writeAscii(out, 32, manifestDigest, DIGEST_FIELD);
  writeAscii(out, 32 + DIGEST_FIELD, packDigest, DIGEST_FIELD);
  return out;
}

const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function isLiveArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    if (ARRAY_BUFFER_DETACHED_GETTER && ARRAY_BUFFER_DETACHED_GETTER.call(value)) return false;
    return true;
  } catch {
    return false;
  }
}

export function isPackV4(buf: ArrayBuffer): boolean {
  if (!isLiveArrayBuffer(buf)) return false;
  if (buf.byteLength < 8) return false;
  const bytes = new Uint8Array(buf, 0, 8);
  return String.fromCharCode(...bytes) === PACK_V4_MAGIC;
}

export function inspectPackV4(buf: ArrayBuffer): { format: 4; version: number; flags: number; sections: Array<{ name: string; schema: number; encoding: string; required: boolean; offset: number; length: number; digest: string }>; manifest: PackManifestV4; manifestDigest: string; packDigest: string } {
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
  const { sections, manifestDigest, packDigest: storedPackDigest } = readVerifiedContainer(buf);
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
  if (!isPlainObject(meta) || meta.version !== 4 || !Array.isArray(entries) || !Array.isArray(chunks)) {
    throw new Error('Invalid v4 required section schema.');
  }
  const postingsBytes = sections.get('postings')!;
  if (postingsBytes.byteLength % 4) throw new Error('Invalid v4 postings section length.');
  const postings = new Uint32Array(postingsBytes.byteLength / 4);
  const pdv = new DataView(postingsBytes.buffer, postingsBytes.byteOffset, postingsBytes.byteLength);
  for (let i = 0; i < postings.length; i++) postings[i] = pdv.getUint32(i * 4, true);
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
  if (blocks.length !== (meta.stats as { blocks?: unknown } | undefined)?.blocks) {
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
      (value.perVectorScale !== undefined && typeof value.perVectorScale !== 'boolean') ||
      !Array.isArray(value.vecs) ||
      !Number.isSafeInteger(value.dims) ||
      (value.dims as number) < 1 ||
      value.vecs.length !== blocks.length * (value.dims as number) ||
      value.vecs.some((v: unknown) => typeof v !== 'number' || !Number.isInteger(v) || v < -128 || v > 127) ||
      (value.scales !== undefined &&
        (!Array.isArray(value.scales) ||
          value.scales.length !== blocks.length ||
          value.scales.some((v: unknown) => typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 65535)))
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
      scales: Array.isArray(value.scales) ? Uint16Array.from(value.scales as number[]) : undefined,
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
  if (dirStart + directoryLength !== headerLength || headerLength > buf.byteLength) {
    throw new Error('Invalid v4 pack header length.');
  }
  const raw = new Uint8Array(buf);
  const headerManifestBytes = new Uint8Array(buf, manifestStart, manifestLength);
  const manifestDigest = readAscii(raw, 32, DIGEST_FIELD);
  if (manifestDigest !== `sha256-${sha256Hex(headerManifestBytes)}`) {
    throw new Error('v4 manifest digest mismatch.');
  }
  let manifest: unknown;
  let directory: unknown;
  try {
    manifest = JSON.parse(decodeStrictUtf8(headerManifestBytes));
    directory = JSON.parse(decodeStrictUtf8(new Uint8Array(buf, dirStart, directoryLength)));
  } catch {
    throw new Error('Invalid v4 pack manifest or section directory.');
  }
  if (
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
      (entry.offset as number) < headerLength ||
      (entry.offset as number) > buf.byteLength ||
      (entry.length as number) < 0 ||
      (entry.length as number) > MAX_SECTION ||
      (entry.length as number) > buf.byteLength - (entry.offset as number) ||
      sections.has(entry.name)
    ) {
      throw new Error(`Invalid v4 section: ${String(isPlainObject(entry) ? entry.name ?? '' : '')}.`);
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
      throw new Error(`Overlapping v4 sections: ${ranges[i - 1].name} and ${ranges[i].name}.`);
    }
  }
  const storedPackDigest = readAscii(raw, 32 + DIGEST_FIELD, DIGEST_FIELD);
  const sectionEnd = ranges.reduce((end, range) => Math.max(end, range.end), headerLength);
  if (storedPackDigest !== `sha256-${sha256Hex(new Uint8Array(buf, headerLength, sectionEnd - headerLength))}`) {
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

const OBJECT_PROTO = Object.prototype;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;

function hasExoticBrand(value: object): boolean {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return true;
  try { DATE_GET_TIME.call(value); return true; } catch {}
  try { REGEXP_EXEC.call(value, ''); return true; } catch {}
  if (MAP_SIZE) { try { MAP_SIZE.call(value); return true; } catch {} }
  if (SET_SIZE) { try { SET_SIZE.call(value); return true; } catch {} }
  if (ARRAY_BUFFER_BYTE_LENGTH) { try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch {} }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) { try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch {} }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch {}
  try { WEAK_SET_HAS.call(value, value); return true; } catch {}
  try { PROMISE_THEN.call(value); return true; } catch {}
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== OBJECT_PROTO && proto !== null) return false;
  return !hasExoticBrand(value);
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

function u32Bytes(values: Uint32Array): Uint8Array { const out = new Uint8Array(values.length * 4); const dv = new DataView(out.buffer); for (let i=0;i<values.length;i++) dv.setUint32(i*4, values[i], true); return out; }
function writeAscii(out: Uint8Array, offset: number, value: string, length: number): void { const bytes = new TextEncoder().encode(value); if (bytes.length > length) throw new Error('Digest exceeds v4 header field.'); out.set(bytes, offset); }
function readAscii(out: Uint8Array, offset: number, length: number): string { return new TextDecoder('utf-8', { fatal: true }).decode(out.slice(offset, offset + length)).replace(/\0+$/, ''); }

function analyzeChunk(text: string, id: number, pack: Pack): PackChunk {
  const lines = text.split(/\r?\n/);
  const codeSymbols = [...text.matchAll(/\b(?:class|interface|function|const|let|var|def|fn)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
  const paths = [...text.matchAll(/(?:^|[\s"'`])((?:\.\.?\/|[A-Za-z]:[\\/])[\w./\\-]+)/g)].map((m) => m[1]);
  const tableLines = lines.filter((line) => /^\s*\|.*\|\s*$/.test(line));
  const tableHeaders = tableLines[0] ? tableLines[0].split('|').map((x) => x.trim()).filter(Boolean) : [];
  const kind: PackChunk['kind'] = codeSymbols.length || /```/.test(text) ? 'code' : tableLines.length > 1 ? 'table' : /^\s*#/.test(text) ? 'markdown' : 'document';
  return { id, text, displayText: text, fieldedText: [pack.headings?.[id] ?? '', text, ...codeSymbols, ...paths].filter(Boolean).join(' '), heading: pack.headings?.[id] ?? null, docId: pack.docIds?.[id] ?? null, namespace: pack.namespaces?.[id] ?? null, len: pack.blockTokenLens?.[id] ?? 0, span: { start: 0, end: text.length, lineStart: 1, lineEnd: lines.length }, kind, codeSymbols: [...new Set(codeSymbols)].sort(), paths: [...new Set(paths)].sort(), tableHeaders };
}
