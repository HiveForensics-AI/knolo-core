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

export function hasSemantic(pack: Pack): boolean {
  return Boolean(
    pack.semantic && pack.semantic.dims > 0 && pack.semantic.vecs.length > 0
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
  if (!(buf instanceof ArrayBuffer)) {
    throw new TypeError('Invalid pack buffer: expected ArrayBuffer.');
  }
  if (isPackV4(buf)) return parsePackV4(buf);
  if (buf.byteLength < 16)
    throw new Error('Invalid or truncated pack: missing legacy header.');
  const dv = new DataView(buf);
  const dec = getTextDecoder();
  let offset = 0;

  const metaLen = readLength(dv, offset, buf.byteLength, 'metadata');
  offset += 4;
  const metaJson = dec.decode(new Uint8Array(buf, offset, metaLen));
  offset += metaLen;
  const parsedMeta: unknown = JSON.parse(metaJson);
  if (!isPlainObject(parsedMeta)) {
    throw new Error('Invalid legacy pack metadata.');
  }
  const meta = parsedMeta as unknown as PackMeta;
  const metaVersion = ownField(meta, 'version');
  if (!isNonNegativeSafeInt(metaVersion) || metaVersion < 1 || metaVersion > 3)
    throw new Error(`Unsupported legacy pack version: ${String(metaVersion)}.`);
  const metaAgents = ownField(meta, 'agents');
  if (metaAgents) {
    validateAgentRegistry(metaAgents);
  }

  const lexLen = readLength(dv, offset, buf.byteLength, 'lexicon');
  offset += 4;
  const lexJson = dec.decode(new Uint8Array(buf, offset, lexLen));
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
    lexicon.set(entry[0], entry[1]);
  }

  if (offset + 4 > buf.byteLength)
    throw new Error('Invalid or truncated pack: missing postings length.');
  const postCount = dv.getUint32(offset, true);
  if (postCount > 128 * 1024 * 1024)
    throw new Error('Legacy postings declaration exceeds safety limit.');
  offset += 4;
  if (postCount * 4 > buf.byteLength - offset)
    throw new Error('Invalid or truncated pack: postings exceeds payload.');
  const postings = new Uint32Array(postCount);
  for (let i = 0; i < postCount; i++) {
    postings[i] = dv.getUint32(offset, true);
    offset += 4;
  }

  const blocksLen = readLength(dv, offset, buf.byteLength, 'blocks');
  offset += 4;
  const blocksJson = dec.decode(new Uint8Array(buf, offset, blocksLen));
  offset += blocksLen;
  const parsed = JSON.parse(blocksJson);

  let blocks: string[] = [];
  let headings: (string | null)[] | undefined;
  let docIds: (string | null)[] | undefined;
  let namespaces: (string | null)[] | undefined;
  let blockTokenLens: number[] | undefined;

  let blocksAreStrings = Array.isArray(parsed);
  if (blocksAreStrings) {
    for (let index = 0; index < parsed.length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(parsed, index) || typeof parsed[index] !== 'string') {
        blocksAreStrings = false;
        break;
      }
    }
  }
  if (blocksAreStrings) {
    blocks = parsed as string[];
  } else if (Array.isArray(parsed)) {
    blocks = [];
    headings = [];
    docIds = [];
    namespaces = [];
    blockTokenLens = [];
    for (const it of parsed) {
      if (it && typeof it === 'object') {
        blocks.push(String(it.text ?? ''));
        headings.push(it.heading ?? null);
        docIds.push(it.docId ?? null);
        namespaces.push(it.namespace ?? null);
        blockTokenLens.push(typeof it.len === 'number' ? it.len : 0);
      } else {
        blocks.push(String(it ?? ''));
        headings.push(null);
        docIds.push(null);
        namespaces.push(null);
        blockTokenLens.push(0);
      }
    }
  }

  let semantic: Pack['semantic'];
  let claimGraph: ClaimGraph | undefined;

  while (offset < buf.byteLength) {
    const sectionStart = offset;
    if (buf.byteLength - offset < 4) break;
    const jsonLen = dv.getUint32(offset, true);
    offset += 4;
    if (jsonLen < 0 || offset + jsonLen > buf.byteLength) {
      offset = sectionStart;
      break;
    }

    let parsed: unknown;
    try {
      const json = dec.decode(new Uint8Array(buf, offset, jsonLen));
      parsed = JSON.parse(json);
    } catch {
      offset = sectionStart;
      break;
    }
    offset += jsonLen;

    if (!semantic && looksLikeSemanticJson(parsed)) {
      if (buf.byteLength - offset < 4) {
        offset = sectionStart;
        break;
      }
      const semBlobLen = dv.getUint32(offset, true);
      offset += 4;
      if (semBlobLen < 0 || offset + semBlobLen > buf.byteLength) {
        offset = sectionStart;
        break;
      }
      const semBlob = new Uint8Array(buf, offset, semBlobLen);
      offset += semBlobLen;
      semantic = parseSemanticSection(parsed, semBlob);
      continue;
    }

    const graph = validateClaimGraph(parsed);
    if (!claimGraph && graph) {
      claimGraph = graph;
      continue;
    }

    offset = sectionStart;
    break;
  }

  if (
    blocks.length > 10_000_000 ||
    (meta.stats?.blocks ?? blocks.length) !== blocks.length
  )
    throw new Error('Invalid legacy pack block count.');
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

function looksLikeSemanticJson(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== 'object') return false;
  const sem = parsed as {
    version?: number;
    encoding?: string;
    blocks?: { vectors?: { byteOffset?: number; length?: number } };
  };
  return (
    sem.version === 1 &&
    sem.encoding === 'int8_l2norm' &&
    typeof sem.blocks?.vectors?.byteOffset === 'number' &&
    typeof sem.blocks?.vectors?.length === 'number'
  );
}

function parseSemanticSection(sem: any, blob: Uint8Array): Pack['semantic'] {
  const vectors = sem?.blocks?.vectors;
  const scales = sem?.blocks?.scales;
  const vecOffset = vectors?.byteOffset ?? 0;
  const vecLen = vectors?.length ?? 0;
  if (
    !isNonNegativeSafeInt(vecOffset) ||
    !isNonNegativeSafeInt(vecLen) ||
    vecOffset + vecLen > blob.byteLength
  ) {
    throw new Error('Invalid legacy pack semantic vector bounds.');
  }

  const vecs = new Int8Array(blob.buffer, blob.byteOffset + vecOffset, vecLen);

  let scaleView: Uint16Array | undefined;
  if (scales) {
    const scaleLen = scales.length ?? 0;
    const scaleOffset = scales.byteOffset ?? 0;
    if (
      !isNonNegativeSafeInt(scaleOffset) ||
      !isNonNegativeSafeInt(scaleLen) ||
      scaleOffset + scaleLen * 2 > blob.byteLength
    ) {
      throw new Error('Invalid legacy pack semantic scale bounds.');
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
  }

  return {
    version: 1,
    modelId: String(sem?.modelId ?? ''),
    dims: Number(sem?.dims ?? 0),
    encoding: 'int8_l2norm',
    perVectorScale: Boolean(sem?.perVectorScale),
    vecs,
    scales: scaleView,
  };
}

async function resolveToBuffer(src: MountOptions['src']): Promise<ArrayBuffer> {
  if (typeof src === 'string') {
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
  if (src instanceof Uint8Array) {
    if (
      src.buffer instanceof ArrayBuffer &&
      src.byteOffset === 0 &&
      src.byteLength === src.buffer.byteLength
    ) {
      return src.buffer;
    }
    const copy = new Uint8Array(src.byteLength);
    copy.set(src);
    return copy.buffer;
  }
  if (src instanceof ArrayBuffer) {
    return src;
  }
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    src instanceof SharedArrayBuffer
  ) {
    const copy = new Uint8Array(src.byteLength);
    copy.set(new Uint8Array(src));
    return copy.buffer;
  }
  throw new TypeError('Expected pack bytes as Uint8Array or ArrayBuffer.');
}
