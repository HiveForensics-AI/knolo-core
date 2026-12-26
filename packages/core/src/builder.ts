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

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Float32Array.prototype);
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

const MAX_AGENT_SNAPSHOT_DEPTH = 32;

const BRAND_REFLECT_APPLY = Reflect.apply;
const BRAND_GET_PROTO = Object.getPrototypeOf;
const BRAND_OBJ_TO_STRING = Object.prototype.toString;
const BRAND_ERROR_IS_ERROR = (
  Error as unknown as { isError?: (v: unknown) => boolean }
).isError;
const BRAND_STRUCTURED_CLONE =
  typeof structuredClone === 'function' ? structuredClone : undefined;
const BRAND_WEAK_PROBE = {};
const BRAND_NOOP = (): void => {};

type NodeUtilTypesSubset = {
  isNativeError?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
          binding?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    const builtin = proc?.getBuiltinModule?.('node:util/types');
    if (builtin) return builtin;
    const binding = proc?.binding?.('util');
    if (binding) return binding;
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
const BRAND_URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;

const BRAND_SLOT_METHODS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [BRAND_WEAK_PROBE]],
  [WeakSet.prototype.has, [BRAND_WEAK_PROBE]],
  [Promise.prototype.then, [BRAND_NOOP, BRAND_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [BRAND_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];

const BRAND_IS_NATIVE_ERROR: ((v: unknown) => boolean) | undefined =
  BRAND_ERROR_IS_ERROR ??
  (NODE_UTIL_TYPES?.isNativeError
    ? (v: unknown) => Boolean(NODE_UTIL_TYPES.isNativeError?.(v))
    : undefined);

function hasErrorIntrinsicBrand(value: object): boolean {
  if (value instanceof Error) return true;
  if (BRAND_IS_NATIVE_ERROR) return BRAND_IS_NATIVE_ERROR(value);
  if (
    BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []) === '[object Error]'
  ) {
    return true;
  }
  if (BRAND_STRUCTURED_CLONE) {
    const descs = Object.getOwnPropertyDescriptors(value);
    let hasAccessor = false;
    for (const k of Reflect.ownKeys(descs)) {
      const d = (descs as Record<PropertyKey, PropertyDescriptor>)[k];
      if (d && (typeof d.get === 'function' || typeof d.set === 'function')) {
        hasAccessor = true;
        break;
      }
    }
    if (!hasAccessor) {
      try {
        if (BRAND_STRUCTURED_CLONE(value) instanceof Error) return true;
      } catch {
        // Uncloneable own property; fall through
      }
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
  if (hasErrorIntrinsicBrand(value)) return true;
  if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
  if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
  for (const [fn, args] of BRAND_SLOT_METHODS) {
    try {
      BRAND_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  for (const getter of [
    BRAND_REGEXP_SOURCE,
    BRAND_AB_LEN,
    BRAND_SAB_LEN,
    BRAND_URL_HREF,
  ]) {
    if (!getter) continue;
    try {
      BRAND_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  const rawTag = BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []);
  if (rawTag !== '[object Object]') return true;
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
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
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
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
    return Object.prototype.toString.call(value);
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
    isArr = Array.isArray(value);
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
    const length = arr.length;
    ancestors.add(arr);
    try {
      const copy: unknown[] = [];
      for (let i = 0; i < length; i += 1) {
        if (arr.length !== length) {
          throw new Error('agent registry array changed during normalization.');
        }
        if (!Object.prototype.hasOwnProperty.call(arr, i)) {
          throw new Error('agent registry must not contain sparse arrays.');
        }
        const item = arr[i];
        if (arr.length !== length) {
          throw new Error('agent registry array changed during normalization.');
        }
        copy.push(snapshotAgentValue(item, depth + 1, ancestors));
      }
      if (arr.length !== length) {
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
      Object.defineProperty(copy, key, {
        value: snapshotAgentValue(item, depth + 1, ancestors),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  } finally {
    ancestors.delete(value);
  }
}

function ownOption(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function toFloat32ArrayView(value: unknown, index: number): Float32Array {
  let isFloat32 = false;
  if (ArrayBuffer.isView(value)) {
    if (TYPED_ARRAY_TAG) {
      try {
        isFloat32 = TYPED_ARRAY_TAG.call(value) === 'Float32Array';
      } catch {
        isFloat32 = false;
      }
    } else {
      isFloat32 = value instanceof Float32Array;
    }
  }
  if (!isFloat32) {
    throw new Error(`semantic.embeddings[${index}] must be a Float32Array.`);
  }
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Float32Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Float32Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Float32Array).byteLength;
    new DataView(buffer);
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
  const rawRegistry = Array.isArray(input)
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
  if (!Array.isArray(embeddings) || embeddings.length !== blockCount) {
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
    if (embeddings.length !== blockCount) {
      throw new Error(
        `semantic.embeddings must be provided with one embedding per block (expected ${blockCount}).`
      );
    }
    if (!Object.prototype.hasOwnProperty.call(embeddings, i)) {
      throw new Error(`semantic.embeddings[${i}] must be a Float32Array.`);
    }
    const rawEmbedding = embeddings[i];
    if (embeddings.length !== blockCount) {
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
  if (
    embeddings.length !== blockCount ||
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
  let isArr = false;
  try {
    isArr = Array.isArray(docs);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new Error(
      'buildPack expects an array of docs: [{ text, id?, heading?, namespace? }, ...]'
    );
  }

  const docCount = docs.length;
  const validated: BuildInputDoc[] = [];
  for (let i = 0; i < docCount; i++) {
    if (docs.length !== docCount) {
      throw new Error('buildPack docs array changed during normalization.');
    }
    if (!Object.prototype.hasOwnProperty.call(docs, i)) {
      throw new Error(
        `Invalid doc at index ${i}: expected an object with a string "text" field.`
      );
    }
    const doc = docs[i];
    if (docs.length !== docCount) {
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
    if (id !== undefined) snapshot.id = id;
    if (heading !== undefined) snapshot.heading = heading;
    if (namespace !== undefined) snapshot.namespace = namespace;
    if (docs.length !== docCount) {
      throw new Error('buildPack docs array changed during normalization.');
    }
    validated.push(snapshot);
  }
  if (docs.length !== docCount) {
    throw new Error('buildPack docs array changed during normalization.');
  }
  return validated;
}
