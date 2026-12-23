/*
 * query.ts
 *
 * Deterministic, embedding-free retrieval with:
 *  - REQUIRED phrase enforcement (quoted and requirePhrases)
 *  - Proximity bonus based on min cover span
 *  - Optional heading overlap boost
 *  - Stable block-id tie-breaking
 *  - Near-duplicate suppression + MMR diversity
 */

import { tokenize, parsePhrases, normalize } from './tokenize.js';
import { rankBM25L } from './rank.js';
import type { Pack } from './pack.js';
import { minCoverSpan, proximityMultiplier } from './quality/proximity.js';
import { diversifyAndDedupe } from './quality/diversify.js';
import { decodeScaleF16, quantizeEmbeddingInt8L2Norm } from './semantic.js';
import { expandQueryWithGraph } from './graph/query_expand.js';
import type { RetrievalEvidence, SemanticSidecar } from './semantic/types.js';
import { rerankCandidates } from './semantic/rerank.js';
import { parseSidecar } from './semantic/sidecar.js';
import { createRetrievalPlan, type RetrievalPlan } from './retrieval_plan.js';
import {
  createLegacyLexicalPostingsReader,
  type LexicalPostingsReader,
} from './compression/vqf1/lexical_postings.js';
import { createVqfLexicalPostingsReader } from './compression/vqf1/postings.js';

export type QueryOptions = {
  topK?: number;
  minScore?: number;
  requirePhrases?: string[];
  namespace?: string | string[];
  source?: string | string[];
  queryExpansion?: {
    enabled?: boolean;
    docs?: number;
    terms?: number;
    weight?: number;
    minTermLength?: number;
  };
  graph?: {
    expand?: boolean;
    maxExtraTerms?: number;
    predicates?: string[];
  };
  semantic?: {
    enabled?: boolean;
    mode?: 'rerank';
    topN?: number;
    minLexConfidence?: number;
    blend?: {
      enabled?: boolean;
      wLex?: number;
      wSem?: number;
    };
    queryEmbedding?: Float32Array;
    sidecar?: SemanticSidecar;
    provider?: {
      type: 'ollama';
      modelId: string;
      endpoint?: string;
    };
    sidecarPath?: string;
    minSemanticScore?: number;
    force?: boolean;
  };
};

export type QueryWithPlanResult = { hits: Hit[]; plan: RetrievalPlan };

export function queryWithPlan(
  pack: Pack,
  q: string,
  opts: QueryOptions = {}
): QueryWithPlanResult {
  validateQueryOptions(opts);
  const namespace = normalizeNamespaceFilter(opts.namespace);
  const source = normalizeSourceFilter(opts.source);
  const requiredPhrases = [
    ...parsePhrases(q).map((seq) => seq.map(normalize)),
    ...(opts.requirePhrases ?? []).map((phrase) =>
      tokenize(phrase).map((token) => token.term)
    ),
  ];
  const plan = createRetrievalPlan({
    version: 'retrieval-v4.0',
    analyzer: pack.meta.analyzer
      ? { id: pack.meta.analyzer.id, digest: pack.meta.analyzer.digest }
      : undefined,
    normalize: 'unicode-nfkd-diacritic-fold-v1',
    scope: {
      namespace: [...namespace].sort(),
      source: [...source].sort(),
      requiredPhrases,
    },
    generate: [
      'lexical-postings',
      ...(opts.queryExpansion?.enabled === false
        ? []
        : ['pseudo-relevance-expansion']),
      ...(opts.graph?.expand ? ['claim-graph-expansion'] : []),
      ...(pack.chunks ? ['fielded-chunks'] : []),
    ],
    constrain: ['namespace', 'source', 'required-phrases'],
    expand: {
      enabled: opts.queryExpansion?.enabled !== false,
      graph: opts.graph?.expand === true,
    },
    rescore: [
      'bm25l',
      'proximity',
      'heading',
      ...(opts.semantic?.enabled ? ['semantic-grounded-rerank'] : []),
    ],
    semantic: { enabled: opts.semantic?.enabled === true, grounded: true },
    diversify: 'stable-id-mmr-v1',
    options: normalizePlanOptions(opts, namespace, source, requiredPhrases),
  });
  const hits = query(pack, q, {
    ...opts,
    __planHash: plan.planHash,
  } as QueryOptions & { __planHash?: string });
  return { hits, plan };
}

function normalizePlanOptions(
  opts: QueryOptions,
  namespace: Iterable<string>,
  source: Iterable<string>,
  requiredPhrases: string[][]
): Record<string, unknown> {
  return {
    topK: opts.topK ?? 10,
    minScore: opts.minScore ?? 0,
    namespace: [...namespace].sort(),
    source: [...source].sort(),
    requiredPhrases,
    queryExpansion: {
      enabled: opts.queryExpansion?.enabled ?? true,
      docs: opts.queryExpansion?.docs ?? 3,
      terms: opts.queryExpansion?.terms ?? 4,
      weight: opts.queryExpansion?.weight ?? 0.35,
      minTermLength: opts.queryExpansion?.minTermLength ?? 3,
    },
    graph: {
      expand: opts.graph?.expand ?? false,
      maxExtraTerms: opts.graph?.maxExtraTerms ?? 12,
      predicates: opts.graph?.predicates
        ? opts.graph.predicates.map((p) => normalize(p)).sort()
        : ['defined_as', 'is', 'mentions', 'ref'],
    },
    semantic: {
      enabled: opts.semantic?.enabled ?? false,
      mode: opts.semantic?.mode ?? 'rerank',
      topN: opts.semantic?.topN ?? 50,
      minLexConfidence: clamp01(opts.semantic?.minLexConfidence ?? 0.35),
      minSemanticScore: opts.semantic?.minSemanticScore ?? null,
      force: opts.semantic?.force ?? false,
      blend: {
        enabled: opts.semantic?.blend?.enabled ?? true,
        wLex: opts.semantic?.blend?.wLex ?? 0.75,
        wSem: opts.semantic?.blend?.wSem ?? 0.25,
      },
      provider: opts.semantic?.provider ?? null,
      sidecarPath: opts.semantic?.sidecarPath ?? null,
      sidecar: opts.semantic?.sidecar ?? null,
      queryEmbedding: opts.semantic?.queryEmbedding
        ? Array.from(opts.semantic.queryEmbedding)
        : null,
    },
  };
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const QUERY_TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_VALUE_OF_FNS = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasQueryBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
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
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (QUERY_TYPED_ARRAY_TAG_GETTER) {
    try {
      if (
        REFLECT_APPLY(QUERY_TYPED_ARRAY_TAG_GETTER, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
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
  for (const fn of BOXED_VALUE_OF_FNS) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainQueryObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasQueryBuiltinBrand(value);
  } catch {
    return false;
  }
}

function hasOwnQueryKey(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownQueryField(obj: Record<string, unknown>, key: string): unknown {
  return hasOwnQueryKey(obj, key) ? obj[key] : undefined;
}

function isDenseStringArray(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwnQueryKey(value, i) || typeof value[i] !== 'string') {
      return false;
    }
  }
  return true;
}

function isValidQueryFloat32Array(value: unknown): value is Float32Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return false;
  }
  let isFloat32 = value instanceof Float32Array;
  if (!isFloat32 && QUERY_TYPED_ARRAY_TAG_GETTER) {
    try {
      isFloat32 = QUERY_TYPED_ARRAY_TAG_GETTER.call(value) === 'Float32Array';
    } catch {
      return false;
    }
  }
  if (!isFloat32) return false;
  try {
    new DataView(value.buffer);
  } catch {
    return false;
  }
  const vec = value as Float32Array;
  for (let i = 0; i < vec.length; i += 1) {
    if (!Number.isFinite(vec[i])) return false;
  }
  return true;
}

export function validateQueryOptions(opts?: QueryOptions): void {
  if (opts === undefined) return;
  if (!isPlainQueryObject(opts)) {
    throw new Error(
      'query(...): options must be a plain object when provided.'
    );
  }
  const topK = ownQueryField(opts, 'topK');
  if (topK !== undefined && (!Number.isInteger(topK) || (topK as number) < 1)) {
    throw new Error('query(...): topK must be a positive integer.');
  }
  const minScore = ownQueryField(opts, 'minScore');
  if (
    minScore !== undefined &&
    (typeof minScore !== 'number' ||
      !Number.isFinite(minScore) ||
      minScore < 0 ||
      Object.is(minScore, -0))
  ) {
    throw new Error('query(...): minScore must be a finite number >= 0.');
  }
  const requirePhrases = ownQueryField(opts, 'requirePhrases');
  if (requirePhrases !== undefined && !isDenseStringArray(requirePhrases)) {
    throw new Error(
      'query(...): requirePhrases must be an array of strings when provided.'
    );
  }
  validateStringOrStringArrayOption(
    'namespace',
    ownQueryField(opts, 'namespace') as string | string[] | undefined
  );
  validateStringOrStringArrayOption(
    'source',
    ownQueryField(opts, 'source') as string | string[] | undefined
  );
  const qe = ownQueryField(opts, 'queryExpansion');
  if (qe !== undefined) {
    if (!isPlainQueryObject(qe)) {
      throw new Error(
        'query(...): queryExpansion must be a plain object when provided.'
      );
    }
    const enabled = ownQueryField(qe, 'enabled');
    if (enabled !== undefined && typeof enabled !== 'boolean') {
      throw new Error(
        'query(...): queryExpansion.enabled must be a boolean when provided.'
      );
    }
    const docs = ownQueryField(qe, 'docs');
    if (
      docs !== undefined &&
      (!Number.isInteger(docs) || (docs as number) < 1)
    ) {
      throw new Error(
        'query(...): queryExpansion.docs must be a positive integer.'
      );
    }
    const terms = ownQueryField(qe, 'terms');
    if (
      terms !== undefined &&
      (!Number.isInteger(terms) || (terms as number) < 1)
    ) {
      throw new Error(
        'query(...): queryExpansion.terms must be a positive integer.'
      );
    }
    const weight = ownQueryField(qe, 'weight');
    if (
      weight !== undefined &&
      (typeof weight !== 'number' ||
        !Number.isFinite(weight) ||
        weight < 0 ||
        Object.is(weight, -0))
    ) {
      throw new Error(
        'query(...): queryExpansion.weight must be a finite number >= 0.'
      );
    }
    const minTermLength = ownQueryField(qe, 'minTermLength');
    if (
      minTermLength !== undefined &&
      (!Number.isInteger(minTermLength) || (minTermLength as number) < 1)
    ) {
      throw new Error(
        'query(...): queryExpansion.minTermLength must be a positive integer.'
      );
    }
  }
  const graph = ownQueryField(opts, 'graph');
  if (graph !== undefined) {
    if (!isPlainQueryObject(graph)) {
      throw new Error(
        'query(...): graph must be a plain object when provided.'
      );
    }
    const expand = ownQueryField(graph, 'expand');
    if (expand !== undefined && typeof expand !== 'boolean') {
      throw new Error(
        'query(...): graph.expand must be a boolean when provided.'
      );
    }
    const maxExtraTerms = ownQueryField(graph, 'maxExtraTerms');
    if (
      maxExtraTerms !== undefined &&
      (!Number.isInteger(maxExtraTerms) || (maxExtraTerms as number) < 1)
    ) {
      throw new Error(
        'query(...): graph.maxExtraTerms must be a positive integer.'
      );
    }
    const predicates = ownQueryField(graph, 'predicates');
    if (predicates !== undefined && !isDenseStringArray(predicates)) {
      throw new Error(
        'query(...): graph.predicates must be an array of strings when provided.'
      );
    }
  }
  validateSemanticQueryOptions(
    ownQueryField(opts, 'semantic') as QueryOptions['semantic']
  );
}

export function validateSemanticQueryOptions(
  options?: QueryOptions['semantic']
): void {
  if (options === undefined) return;
  if (!isPlainQueryObject(options)) {
    throw new Error(
      'query(...): semantic must be a plain object when provided.'
    );
  }
  const enabled = ownQueryField(options, 'enabled');
  if (enabled !== undefined && typeof enabled !== 'boolean') {
    throw new Error(
      'query(...): semantic.enabled must be a boolean when provided.'
    );
  }
  const mode = ownQueryField(options, 'mode');
  if (mode !== undefined && mode !== 'rerank') {
    throw new Error(
      'query(...): semantic.mode currently only supports "rerank".'
    );
  }
  const topN = ownQueryField(options, 'topN');
  if (topN !== undefined && (!Number.isInteger(topN) || (topN as number) < 1)) {
    throw new Error('query(...): semantic.topN must be a positive integer.');
  }
  const minLexConfidence = ownQueryField(options, 'minLexConfidence');
  if (
    minLexConfidence !== undefined &&
    (typeof minLexConfidence !== 'number' ||
      !Number.isFinite(minLexConfidence) ||
      minLexConfidence < 0 ||
      minLexConfidence > 1 ||
      Object.is(minLexConfidence, -0))
  ) {
    throw new Error(
      'query(...): semantic.minLexConfidence must be a finite number between 0 and 1.'
    );
  }
  const queryEmbedding = ownQueryField(options, 'queryEmbedding');
  if (
    queryEmbedding !== undefined &&
    !isValidQueryFloat32Array(queryEmbedding)
  ) {
    throw new Error(
      'query(...): semantic.queryEmbedding must be a finite, non-detached Float32Array.'
    );
  }
  const sidecarPath = ownQueryField(options, 'sidecarPath');
  if (sidecarPath !== undefined && typeof sidecarPath !== 'string') {
    throw new Error(
      'query(...): semantic.sidecarPath must be a string when provided.'
    );
  }
  const minSemanticScore = ownQueryField(options, 'minSemanticScore');
  if (
    minSemanticScore !== undefined &&
    (typeof minSemanticScore !== 'number' ||
      !Number.isFinite(minSemanticScore) ||
      minSemanticScore < 0 ||
      minSemanticScore > 1 ||
      Object.is(minSemanticScore, -0))
  ) {
    throw new Error(
      'query(...): semantic.minSemanticScore must be a finite number between 0 and 1.'
    );
  }
  const provider = ownQueryField(options, 'provider');
  if (provider !== undefined) {
    if (!isPlainQueryObject(provider)) {
      throw new Error(
        'query(...): semantic.provider must be a plain object when provided.'
      );
    }
    if (ownQueryField(provider, 'type') !== 'ollama') {
      throw new Error('query(...): semantic.provider.type must be "ollama".');
    }
    const modelId = ownQueryField(provider, 'modelId');
    if (typeof modelId !== 'string' || !modelId.trim()) {
      throw new Error(
        'query(...): semantic.provider.modelId must be a non-empty string.'
      );
    }
  }
  const blend = ownQueryField(options, 'blend');
  if (blend !== undefined) {
    if (!isPlainQueryObject(blend)) {
      throw new Error(
        'query(...): semantic.blend must be a plain object when provided.'
      );
    }
    const blendEnabled = ownQueryField(blend, 'enabled');
    if (blendEnabled !== undefined && typeof blendEnabled !== 'boolean') {
      throw new Error(
        'query(...): semantic.blend.enabled must be a boolean when provided.'
      );
    }
    const wLex = ownQueryField(blend, 'wLex');
    if (
      wLex !== undefined &&
      (typeof wLex !== 'number' ||
        !Number.isFinite(wLex) ||
        wLex < 0 ||
        Object.is(wLex, -0))
    ) {
      throw new Error(
        'query(...): semantic.blend.wLex must be a finite number >= 0.'
      );
    }
    const wSem = ownQueryField(blend, 'wSem');
    if (
      wSem !== undefined &&
      (typeof wSem !== 'number' ||
        !Number.isFinite(wSem) ||
        wSem < 0 ||
        Object.is(wSem, -0))
    ) {
      throw new Error(
        'query(...): semantic.blend.wSem must be a finite number >= 0.'
      );
    }
  }
  const force = ownQueryField(options, 'force');
  if (force !== undefined && typeof force !== 'boolean') {
    throw new Error(
      'query(...): semantic.force must be a boolean when provided.'
    );
  }
}

export type Hit = {
  blockId: number;
  score: number;
  text: string;
  source?: string;
  namespace?: string;
  evidence?: RetrievalEvidence;
};

type Candidate = {
  tf: Map<number, number>;
  pos: Map<number, number[]>;
  hasPhrase?: boolean;
  headingScore?: number;
  fieldScore?: number;
};

/**
 * Apply every hard retrieval boundary to a candidate set.
 *
 * This function is deliberately shared by the initial lexical scan and every
 * later candidate-producing stage. Relevance stages may add or reorder
 * candidates, but they must never be able to widen a caller's scope.
 */
export function applyHardConstraints(
  pack: Pack,
  candidates: Map<number, Candidate>,
  constraints: {
    namespace?: Set<string>;
    source?: Set<string>;
    requiredPhrases?: string[][];
  }
): void {
  const namespaceFilter = constraints.namespace ?? new Set<string>();
  const sourceFilter = constraints.source ?? new Set<string>();
  const requiredPhrases = constraints.requiredPhrases ?? [];

  for (const [bid, data] of [...candidates]) {
    if (namespaceFilter.size > 0) {
      const namespace =
        typeof pack.namespaces?.[bid] === 'string'
          ? normalize(pack.namespaces[bid] as string)
          : '';
      if (!namespace || !namespaceFilter.has(namespace)) {
        candidates.delete(bid);
        continue;
      }
    }
    if (sourceFilter.size > 0) {
      const source =
        typeof pack.docIds?.[bid] === 'string'
          ? normalize(pack.docIds[bid] as string)
          : '';
      if (!source || !sourceFilter.has(source)) {
        candidates.delete(bid);
        continue;
      }
    }
    if (requiredPhrases.length > 0) {
      const text = pack.blocks[bid] ?? '';
      if (!requiredPhrases.every((phrase) => containsPhrase(text, phrase))) {
        candidates.delete(bid);
        continue;
      }
      data.hasPhrase = true;
    }
  }
}

function harvestTermPostings(
  postings: LexicalPostingsReader,
  idWeights: Map<number, number>,
  candidates: Map<number, Candidate>,
  dfs: Map<number, number>,
  cfg: { collectPositions?: boolean; createCandidates?: boolean }
): void {
  const requested: Array<[number, number]> = [];
  for (const [tid, weight] of idWeights) {
    if (weight > 0 && postings.hasTerm(tid)) requested.push([tid, weight]);
  }
  requested.sort((a, b) => postings.termOrder(a[0]) - postings.termOrder(b[0]));
  const collectPositions = cfg.collectPositions !== false;
  const createCandidates = cfg.createCandidates !== false;
  for (const [tid, weight] of requested) {
    dfs.set(tid, postings.documentFrequency(tid));
    for (const posting of postings.read(tid, { positions: collectPositions })) {
      const bid = posting.blockId;
      if (bid < 0) continue;
      let entry = candidates.get(bid);
      if (!entry && createCandidates) {
        entry = { tf: new Map(), pos: new Map() };
        candidates.set(bid, entry);
      }
      if (!entry) continue;
      const prevTf = entry.tf.get(tid) ?? 0;
      entry.tf.set(tid, prevTf + posting.termFrequency * weight);
      if (collectPositions) entry.pos.set(tid, posting.positions);
    }
  }
}

export function query(pack: Pack, q: string, opts: QueryOptions = {}): Hit[] {
  validateQueryOptions(opts);
  const topK = opts.topK ?? 10;
  const planHash = (opts as QueryOptions & { __planHash?: string }).__planHash;
  const minScore = Number.isFinite(opts.minScore)
    ? Math.max(0, opts.minScore as number)
    : 0;
  const expansionOpts = {
    enabled: opts.queryExpansion?.enabled ?? true,
    docs: Math.max(1, opts.queryExpansion?.docs ?? 3),
    terms: Math.max(1, opts.queryExpansion?.terms ?? 4),
    weight: Math.max(0, opts.queryExpansion?.weight ?? 0.35),
    minTermLength: Math.max(2, opts.queryExpansion?.minTermLength ?? 3),
  };
  const semanticOpts = {
    enabled: opts.semantic?.enabled ?? false,
    mode: opts.semantic?.mode ?? 'rerank',
    topN: Math.max(1, opts.semantic?.topN ?? 50),
    minLexConfidence: clamp01(opts.semantic?.minLexConfidence ?? 0.35),
    blend: {
      enabled: opts.semantic?.blend?.enabled ?? true,
      wLex: Math.max(0, opts.semantic?.blend?.wLex ?? 0.75),
      wSem: Math.max(0, opts.semantic?.blend?.wSem ?? 0.25),
    },
    queryEmbedding: opts.semantic?.queryEmbedding,
    sidecar: resolveSemanticSidecar(
      opts.semantic?.sidecar,
      opts.semantic?.sidecarPath
    ),
    provider: opts.semantic?.provider,
    minSemanticScore: opts.semantic?.minSemanticScore,
    force: opts.semantic?.force ?? false,
  };

  const graphQuery =
    opts.graph?.expand === true
      ? expandQueryWithGraph(pack, q, {
          maxExtraTerms: opts.graph?.maxExtraTerms,
          predicates: opts.graph?.predicates,
        })
      : q;

  // --- Query parsing
  const normTokens = tokenize(graphQuery).map((t) => t.term);

  // Normalize quoted phrases from q
  const quotedRaw = parsePhrases(q);
  const quoted = quotedRaw.map((seq) =>
    seq
      .map((t) => normalize(t))
      .flatMap((s) => s.split(/\s+/))
      .filter(Boolean)
  );

  // Normalize requirePhrases the same way
  const extraReq = (opts.requirePhrases ?? [])
    .map((s) => tokenize(s).map((t) => t.term))
    .filter((arr) => arr.length > 0);

  const requiredPhrases: string[][] = [...quoted, ...extraReq];

  const namespaceFilter = normalizeNamespaceFilter(opts.namespace);
  const sourceFilter = normalizeSourceFilter(opts.source);

  // --- Term ids for the free (unquoted) tokens in q
  const termIds = normTokens
    .map((t) => pack.lexicon.get(t))
    .filter((id): id is number => id !== undefined);

  // If there are no free tokens but there ARE required phrases, we'll fill candidates from phrases later.
  const termSet = new Set(termIds);

  // --- Candidate map
  const candidates = new Map<number, Candidate>();

  // Query-time document frequency collection for BM25 IDF.
  const dfs = new Map<number, number>();

  const postings = pack.vqfLexicalIndex
    ? createVqfLexicalPostingsReader(pack.vqfLexicalIndex)
    : createLegacyLexicalPostingsReader(pack.postings, {
        offsetBlockIds: (pack.meta?.version ?? 1) >= 3,
      });

  function scanForTermIds(
    idWeights: Map<number, number>,
    cfg: { collectPositions?: boolean; createCandidates?: boolean } = {
      collectPositions: true,
      createCandidates: true,
    }
  ) {
    harvestTermPostings(postings, idWeights, candidates, dfs, cfg);
  }

  // 1) Scan using tokens from q (if any)
  if (termSet.size > 0) {
    scanForTermIds(new Map(Array.from(termSet.values(), (tid) => [tid, 1])));
  }

  // Fielded v4 chunks provide deterministic title/heading/code/path/table
  // signals. They can add grounded lexical candidates, but are constrained
  // immediately below like every other candidate-producing stage.
  if (pack.chunks && normTokens.length > 0) {
    const queryTerms = new Set(normTokens);
    for (const chunk of pack.chunks) {
      const positionsByTerm = new Map<string, number[]>();
      for (const { term, pos } of tokenize(chunk.fieldedText ?? chunk.text)) {
        if (!queryTerms.has(term)) continue;
        const positions = positionsByTerm.get(term);
        if (positions) positions.push(pos);
        else positionsByTerm.set(term, [pos]);
      }
      if (positionsByTerm.size === 0) continue;
      const entry: Candidate = candidates.get(chunk.id) ?? {
        tf: new Map(),
        pos: new Map(),
      };
      // Field-only terms still count toward coverage. Insert any missing
      // postings in query order to preserve BM25 summation and receipt scores.
      entry.fieldScore = positionsByTerm.size / queryTerms.size;
      for (const term of queryTerms) {
        const positions = positionsByTerm.get(term);
        if (!positions) continue;
        const tid = pack.lexicon.get(term);
        if (tid === undefined) continue;
        if (!entry.tf.has(tid)) entry.tf.set(tid, positions.length);
        if (!entry.pos.has(tid)) entry.pos.set(tid, positions);
      }
      candidates.set(chunk.id, entry);
    }
    applyHardConstraints(pack, candidates, {
      namespace: namespaceFilter,
      source: sourceFilter,
      requiredPhrases,
    });
  }

  // 2) Phrase-first rescue:
  // If nothing matched the free tokens, but we do have required phrases,
  // build a fallback term set from ALL tokens that appear in those phrases and scan again.
  if (candidates.size === 0 && requiredPhrases.length > 0) {
    const phraseTokenIds = new Set<number>();
    for (const seq of requiredPhrases) {
      for (const t of seq) {
        const id = pack.lexicon.get(t);
        if (id !== undefined) phraseTokenIds.add(id);
      }
    }
    if (phraseTokenIds.size > 0) {
      scanForTermIds(
        new Map(Array.from(phraseTokenIds.values(), (tid) => [tid, 1]))
      );
    }
  }

  applyHardConstraints(pack, candidates, {
    namespace: namespaceFilter,
    source: sourceFilter,
    requiredPhrases,
  });
  if (requiredPhrases.length === 0 && quoted.length > 0) {
    for (const [bid, data] of candidates) {
      const text = pack.blocks[bid] || '';
      data.hasPhrase = quoted.some((seq) => containsPhrase(text, seq));
    }
  }

  // If still nothing, bail early
  if (candidates.size === 0) return [];

  // --- Heading overlap
  if (pack.headings?.length) {
    const qset = new Set(normTokens);
    const qUniqueCount = new Set(normTokens).size || 1;
    for (const [bid, data] of candidates) {
      const h = pack.headings[bid] ?? '';
      const hTerms = tokenize(h || '').map((t) => t.term);
      const overlap = new Set(hTerms.filter((t) => qset.has(t))).size;
      data.headingScore = overlap / qUniqueCount;
    }
  }

  // --- Rank with proximity bonus
  const avgLen =
    pack.meta?.stats?.avgBlockLen ??
    (pack.blocks.length
      ? pack.blocks.reduce((s, b) => s + tokenize(b).length, 0) /
        pack.blocks.length
      : 1);

  const docCount = pack.meta?.stats?.blocks ?? pack.blocks.length;

  let prelim = rankBM25L(
    candidates,
    avgLen,
    docCount,
    dfs,
    pack.blockTokenLens,
    {
      proximityBonus: (cand) => proximityMultiplier(minCoverSpan(cand.pos)),
    }
  );

  if (expansionOpts.enabled && prelim.length > 0) {
    const expansionWeights = deriveExpansionTerms(
      pack,
      prelim,
      termSet,
      requiredPhrases,
      expansionOpts
    );
    if (expansionWeights.size > 0) {
      scanForTermIds(expansionWeights, {
        collectPositions: false,
        createCandidates: true,
      });
      applyHardConstraints(pack, candidates, {
        namespace: namespaceFilter,
        source: sourceFilter,
        requiredPhrases,
      });
      prelim = rankBM25L(
        candidates,
        avgLen,
        docCount,
        dfs,
        pack.blockTokenLens,
        {
          proximityBonus: (cand) => proximityMultiplier(minCoverSpan(cand.pos)),
        }
      );
    }
  }

  if (prelim.length === 0) return [];

  if (minScore > 0) {
    prelim = prelim.filter((item) => item.score >= minScore);
    if (prelim.length === 0) return [];
  }

  const confidence = lexConfidence(prelim);
  let semanticScores: Map<number, number> | undefined;
  let blendedScores: Map<number, number> | undefined;
  const originalLexicalScores = new Map(
    prelim.map((item) => [item.blockId, item.score])
  );
  if (shouldRerankWithSemantic(pack, semanticOpts, confidence)) {
    const semanticResult = rerankLexicalHitsWithSemantic(
      pack,
      prelim,
      semanticOpts
    );
    prelim = semanticResult.hits;
    semanticScores = semanticResult.semanticScores;
    blendedScores = semanticResult.blendedScores;
  }

  const retrievalMode = semanticScores ? 'hybrid' : 'lexical';

  // --- Stable block-id ordering + de-dup/MMR. Relevance scores are never
  // modified by an unrelated query/text signature.
  const pool = prelim.slice(0, topK * 5).map((r) => {
    const text = pack.blocks[r.blockId] || '';
    return {
      blockId: r.blockId,
      score: r.score,
      text,
      source: pack.docIds?.[r.blockId] ?? undefined,
      namespace: pack.namespaces?.[r.blockId] ?? undefined,
      evidence: {
        retrieval: retrievalMode,
        lexicalScore: originalLexicalScores.get(r.blockId) ?? r.score,
        semanticScore: semanticScores?.get(r.blockId),
        blendedScore: blendedScores?.get(r.blockId),
        scoreBreakdown: {
          lexical: originalLexicalScores.get(r.blockId) ?? r.score,
          ...(semanticScores?.has(r.blockId)
            ? { semantic: semanticScores.get(r.blockId) }
            : {}),
          ...(blendedScores?.has(r.blockId)
            ? { blended: blendedScores.get(r.blockId) }
            : {}),
        },
        planHash,
        modelId:
          semanticOpts.provider?.modelId ?? semanticOpts.sidecar?.modelId,
      },
    };
  });

  const finalHits = diversifyAndDedupe(pool, { k: topK });
  return finalHits;
}

export function lexConfidence(hits: Array<{ score: number }>): number {
  if (hits.length === 0) return 0;
  const top1 = Math.max(0, hits[0]?.score ?? 0);
  const top2 = Math.max(0, hits[1]?.score ?? 0);
  const gapRatio = top1 > 0 ? clamp01((top1 - top2) / top1) : 0;
  const strength = top1 > 0 ? top1 / (top1 + 1) : 0;
  return clamp01(0.65 * gapRatio + 0.35 * strength);
}

type ResolvedSemanticOpts = {
  enabled: boolean;
  mode: 'rerank';
  topN: number;
  minLexConfidence: number;
  blend: { enabled: boolean; wLex: number; wSem: number };
  queryEmbedding?: Float32Array;
  sidecar?: SemanticSidecar;
  provider?: { type: 'ollama'; modelId: string; endpoint?: string };
  minSemanticScore?: number;
  force: boolean;
};

function shouldRerankWithSemantic(
  pack: Pack,
  opts: ResolvedSemanticOpts,
  confidence: number
): boolean {
  if (!opts.enabled || opts.mode !== 'rerank') return false;
  if (!pack.semantic && !opts.sidecar) return false;
  if (!opts.queryEmbedding) {
    throw new Error(
      'query(...): semantic.queryEmbedding (Float32Array) is required when semantic.enabled=true.'
    );
  }
  return opts.force || confidence < opts.minLexConfidence;
}

function resolveSemanticSidecar(
  sidecar?: SemanticSidecar,
  sidecarPath?: string
): SemanticSidecar | undefined {
  if (sidecar) return sidecar;
  if (!sidecarPath) return undefined;
  const raw = sidecarPath.trim();
  if (!raw) return undefined;

  if (raw.startsWith('{')) {
    return parseSidecar(raw);
  }

  if (raw.startsWith('data:')) {
    const comma = raw.indexOf(',');
    if (comma <= 0) return undefined;
    const meta = raw.slice(5, comma).toLowerCase();
    const payload = raw.slice(comma + 1);
    const decoded = meta.includes(';base64')
      ? decodeBase64(payload)
      : decodeURIComponent(payload);
    if (!decoded.trim()) return undefined;
    return parseSidecar(decoded);
  }

  return undefined;
}

function decodeBase64(input: string): string {
  const normalized = input.replace(/\s+/g, '');
  const atobFn = (globalThis as { atob?: (s: string) => string }).atob;
  if (typeof atobFn === 'function') return atobFn(normalized);

  const maybeBufferCtor = (
    globalThis as {
      Buffer?: {
        from: (s: string, enc: string) => { toString: (enc: string) => string };
      };
    }
  ).Buffer;
  if (maybeBufferCtor?.from)
    return maybeBufferCtor.from(normalized, 'base64').toString('utf8');

  throw new Error(
    'query(...): Unable to decode semantic.sidecarPath base64 payload in this runtime.'
  );
}

function rerankLexicalHitsWithSemantic(
  pack: Pack,
  prelim: Array<{ blockId: number; score: number }>,
  opts: ResolvedSemanticOpts
): {
  hits: Array<{ blockId: number; score: number }>;
  semanticScores?: Map<number, number>;
  blendedScores?: Map<number, number>;
} {
  if (opts.sidecar && opts.queryEmbedding) {
    const sidecarResult = rerankCandidates({
      lexical: prelim,
      sidecar: opts.sidecar,
      queryEmbedding: opts.queryEmbedding,
      topN: opts.topN,
      blend: opts.blend,
      minSemanticScore: opts.minSemanticScore,
    });
    return {
      hits: sidecarResult.reranked,
      semanticScores: sidecarResult.semanticScores,
      blendedScores: sidecarResult.blendedScores,
    };
  }

  const sem = pack.semantic;
  if (!sem || !opts.queryEmbedding) return { hits: prelim };
  if (
    sem.dims <= 0 ||
    sem.vecs.length === 0 ||
    sem.dims !== opts.queryEmbedding.length
  )
    return { hits: prelim };

  const topN = Math.min(opts.topN, prelim.length);
  const rerankSlice = prelim.slice(0, topN);
  const tail = prelim.slice(topN);
  const lexScores = new Float64Array(topN);
  for (let i = 0; i < topN; i++) lexScores[i] = rerankSlice[i].score;
  const normLex = minMaxNormalizeTyped(lexScores);
  const quantizedQuery = quantizeEmbeddingInt8L2Norm(opts.queryEmbedding);
  const semScores = scoreSemanticInt8(
    quantizedQuery.q,
    quantizedQuery.scale,
    sem,
    rerankSlice
  );
  const normSem = minMaxNormalizeTyped(semScores);

  const denom = opts.blend.wLex + opts.blend.wSem;
  const wLex = denom > 0 ? opts.blend.wLex / denom : 0.5;
  const wSem = denom > 0 ? opts.blend.wSem / denom : 0.5;

  const reranked = new Array<{ blockId: number; score: number }>(topN);
  const semanticScores = new Map<number, number>();
  const blendedScores = new Map<number, number>();
  for (let i = 0; i < topN; i++) {
    const hit = rerankSlice[i];
    semanticScores.set(hit.blockId, normSem[i]);
    blendedScores.set(
      hit.blockId,
      opts.blend.enabled ? wLex * normLex[i] + wSem * normSem[i] : semScores[i]
    );
    reranked[i] = {
      blockId: hit.blockId,
      score: blendedScores.get(hit.blockId) ?? hit.score,
    };
  }
  reranked.sort((a, b) => b.score - a.score || a.blockId - b.blockId);

  return { hits: [...reranked, ...tail], semanticScores, blendedScores };
}

function scoreSemanticInt8(
  queryQ: Int8Array,
  queryScale: number,
  semantic: NonNullable<Pack['semantic']>,
  hits: Array<{ blockId: number }>
): Float64Array {
  const scores = new Float64Array(hits.length);
  const dims = semantic.dims;
  if (queryQ.length !== dims || queryScale === 0) return scores;

  const vecs = semantic.vecs;
  const scales = semantic.scales;
  for (let h = 0; h < hits.length; h++) {
    const blockId = hits[h].blockId;
    if (blockId < 0) continue;
    const base = blockId * dims;
    if (base + dims > vecs.length) continue;

    let dot = 0;
    for (let i = 0; i < dims; i++) {
      dot += queryQ[i] * vecs[base + i];
    }

    const blockScale =
      scales?.[blockId] !== undefined
        ? decodeScaleF16(scales[blockId])
        : 1 / 127;
    scores[h] = dot * queryScale * blockScale;
  }
  return scores;
}

function minMaxNormalizeTyped(values: Float64Array): Float64Array {
  if (values.length === 0) return values;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    const out = new Float64Array(values.length);
    out.fill(1);
    return out;
  }
  const out = new Float64Array(values.length);
  const span = max - min;
  for (let i = 0; i < values.length; i++) {
    out[i] = clamp01((values[i] - min) / span);
  }
  return out;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function deriveExpansionTerms(
  pack: Pack,
  prelim: Array<{ blockId: number; score: number }>,
  baseTermSet: Set<number>,
  requiredPhrases: string[][],
  opts: { docs: number; terms: number; weight: number; minTermLength: number }
): Map<number, number> {
  if (prelim.length === 0 || opts.weight <= 0) return new Map();

  const forbidden = new Set(baseTermSet);
  for (const seq of requiredPhrases) {
    for (const term of seq) {
      const tid = pack.lexicon.get(term);
      if (tid !== undefined) forbidden.add(tid);
    }
  }

  const cap = Math.min(opts.docs, prelim.length);
  const bestScore = Math.max(prelim[0]?.score ?? 0, 1e-6);
  const termScores = new Map<number, number>();

  for (let i = 0; i < cap; i++) {
    const item = prelim[i];
    const text = pack.blocks[item.blockId] ?? '';
    const docWeight = Math.max(item.score / bestScore, 0.2);
    const localTfs = new Map<number, number>();

    for (const tok of tokenize(text)) {
      if (tok.term.length < opts.minTermLength) continue;
      const tid = pack.lexicon.get(tok.term);
      if (tid === undefined || forbidden.has(tid)) continue;
      localTfs.set(tid, (localTfs.get(tid) ?? 0) + 1);
    }

    for (const [tid, tf] of localTfs) {
      termScores.set(tid, (termScores.get(tid) ?? 0) + tf * docWeight);
    }
  }

  const selected = [...termScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, opts.terms);

  return new Map(
    selected.map(([tid, score]) => [
      tid,
      opts.weight * Math.max(0.5, Math.min(1.5, score)),
    ])
  );
}

/** Ordered phrase check using the SAME tokenizer/normalizer path as the index. */
function containsPhrase(text: string, seq: string[]): boolean {
  if (seq.length === 0) return false;
  const seqNorm = tokenize(seq.join(' ')).map((t) => t.term);
  const toks = tokenize(text).map((t) => t.term);
  outer: for (let i = 0; i <= toks.length - seqNorm.length; i++) {
    for (let j = 0; j < seqNorm.length; j++) {
      if (toks[i + j] !== seqNorm[j]) continue outer;
    }
    return true;
  }
  return false;
}

function normalizeNamespaceFilter(input?: string | string[]): Set<string> {
  if (input === undefined) return new Set();
  const values = Array.isArray(input) ? input : [input];
  return new Set(values.map((v) => normalize(v)).filter(Boolean));
}

function normalizeSourceFilter(input?: string | string[]): Set<string> {
  if (input === undefined) return new Set();
  const values = Array.isArray(input) ? input : [input];
  return new Set(values.map((v) => normalize(v)).filter(Boolean));
}

function validateStringOrStringArrayOption(
  name: string,
  value?: string | string[]
): void {
  if (value === undefined) return;
  const valid = typeof value === 'string' || isDenseStringArray(value);
  if (!valid) {
    throw new Error(
      `query(...): ${name} must be a string or an array of strings when provided.`
    );
  }
}
