import { digest } from '../experimental/kar/canonicalize.js';
import { isKnowledgeImageV5, mountKnowledgeImageV5, type KnowledgeImageV5, type KnowledgeObjectV1 } from '../knowledge_image_v5.js';
import { queryKnowledgeImageV5 } from '../knowledge_query_v5.js';
import { mountPackFromBuffer, type Pack } from '../pack.runtime.js';
import { packDigest, queryWithReceipt, type QueryReceipt } from '../receipt.js';
import { normalize } from '../tokenize.js';
import { sha256Hex } from '../utils/sha256.js';
import { getTextDecoder, getTextEncoder } from '../utils/utf8.js';
import { CortexError } from './errors.js';
import { CORTEX_LIMITS } from './policy.js';
import type { CortexImageIdentity, CortexPolicyV1, CortexQueryReceiptV1 } from './types.js';

export type RetrievedHit = {
  id: string;
  score: number;
  source?: string;
  excerpt: string;
  sourceDigest: string;
};

export type CortexRetriever = (input: { query: string; limit: number }) => CortexRetrieverResult | Promise<CortexRetrieverResult>;

export type CortexRetrieverResult = {
  hits: Array<{ id: string; score?: number }>;
};

export type CortexRetrieval = {
  hits: RetrievedHit[];
  receipt: CortexQueryReceiptV1;
  normalizedQuery: string;
  /** Full V4 receipt behind `receipt.replayHash`. Verification reads it for older traces. */
  v4Receipt?: QueryReceipt;
};

export type CortexMounted = {
  image: CortexImageIdentity;
  bytes: Uint8Array;
  pack?: Pack;
  v5?: KnowledgeImageV5;
  ids: ReadonlySet<string>;
  byId: ReadonlyMap<string, RetrievedHit>;
};

export function mountCortexImage(input: Uint8Array | ArrayBuffer): CortexMounted {
  try {
    const bytes = copyBytes(input);
    if (isKnowledgeImageV5(bytes)) return mountV5(bytes);
    return mountV4(bytes);
  } catch (error) {
    if (error instanceof CortexError) throw error;
    throw new CortexError('CORTEX_IMAGE_INVALID', error instanceof Error ? error.message : 'Image could not be mounted.', 'image', error);
  }
}

export function normalizeCortexQuery(query: string): string {
  if (typeof query !== 'string') {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Retrieval query must be a string.', 'query');
  }
  return normalize(query).replace(/\s+/gu, ' ').trim();
}

export function roundScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  if (Math.abs(score) >= 1e15) return score;
  const rounded = Math.round(score * 1e6) / 1e6;
  return rounded === 0 ? 0 : rounded;
}

const v5ObjectsIndex = new WeakMap<KnowledgeImageV5, Map<string, KnowledgeObjectV1>>();

class LazyHitMap implements ReadonlyMap<string, RetrievedHit> {
  private readonly cache = new Map<string, RetrievedHit>();

  constructor(
    private readonly ids: ReadonlySet<string>,
    private readonly hydrate: (id: string) => RetrievedHit | undefined,
  ) {}

  get size(): number {
    return this.ids.size;
  }

  has(key: string): boolean {
    return this.ids.has(key);
  }

  get(key: string): RetrievedHit | undefined {
    if (!this.ids.has(key)) return undefined;
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    const hydrated = this.hydrate(key);
    if (hydrated !== undefined) this.cache.set(key, hydrated);
    return hydrated;
  }

  keys(): MapIterator<string> {
    return this.ids.values();
  }

  *values(): MapIterator<RetrievedHit> {
    for (const id of this.ids) {
      const hit = this.get(id);
      if (hit !== undefined) yield hit;
    }
  }

  *entries(): MapIterator<[string, RetrievedHit]> {
    for (const id of this.ids) {
      const hit = this.get(id);
      if (hit !== undefined) yield [id, hit];
    }
  }

  [Symbol.iterator](): MapIterator<[string, RetrievedHit]> {
    return this.entries();
  }

  forEach(
    callbackfn: (value: RetrievedHit, key: string, map: ReadonlyMap<string, RetrievedHit>) => void,
    thisArg?: unknown,
  ): void {
    for (const id of this.ids) {
      const hit = this.get(id);
      if (hit !== undefined) callbackfn.call(thisArg, hit, id, this);
    }
  }
}

export async function retrieveHits(
  mounted: CortexMounted,
  policy: CortexPolicyV1,
  query: string,
  retriever: CortexRetriever | undefined,
  queryEmbedding?: Float32Array,
): Promise<CortexRetrieval> {
  if (!mounted || typeof mounted !== 'object' || Array.isArray(mounted)) {
    throw new CortexError('CORTEX_IMAGE_INVALID', 'Mounted image is invalid.', 'image');
  }
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Policy must be an object.', 'policy');
  }
  const maxCandidates = Object.prototype.hasOwnProperty.call(policy, 'maxCandidatesPerRound')
    ? policy.maxCandidatesPerRound
    : undefined;
  if (
    typeof maxCandidates !== 'number' ||
    !Number.isInteger(maxCandidates) ||
    maxCandidates < 1 ||
    maxCandidates > CORTEX_LIMITS.maxCandidatesPerRound
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `maxCandidatesPerRound must be an integer from 1 to ${CORTEX_LIMITS.maxCandidatesPerRound}.`,
      'maxCandidatesPerRound',
    );
  }
  if (retriever !== undefined && typeof retriever !== 'function') {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Retriever must be a function.', 'retriever');
  }
  const normalizedQuery = normalizeCortexQuery(query);
  if (!normalizedQuery) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Retrieval query is empty.', 'query');
  }
  if (retriever) return retrieveHost(mounted, maxCandidates, query, normalizedQuery, retriever);
  const v5 = mounted.v5;
  if (v5) return retrieveV5(mounted, v5, maxCandidates, query, normalizedQuery);
  const pack = mounted.pack;
  if (!pack) throw new CortexError('CORTEX_IMAGE_INVALID', 'No pack is mounted.', 'image');
  return retrieveV4(mounted, pack, policy, maxCandidates, query, normalizedQuery, queryEmbedding);
}

function mountV4(bytes: Uint8Array): CortexMounted {
  const pack = mountPackFromBuffer(asArrayBuffer(bytes));
  const ids = new Set<string>();
  for (let blockId = 0; blockId < pack.blocks.length; blockId++) {
    ids.add(`block:${blockId}`);
  }
  const byId = new LazyHitMap(ids, (id) => {
    if (!id.startsWith('block:')) return undefined;
    const blockId = Number(id.slice(6));
    if (!Number.isInteger(blockId) || blockId < 0 || blockId >= pack.blocks.length) return undefined;
    return hitFromBlock(pack, blockId, 0);
  });
  return {
    image: { kind: 'v4-pack', stateRoot: packDigest(pack) },
    bytes,
    pack,
    ids,
    byId,
  };
}

function mountV5(bytes: Uint8Array): CortexMounted {
  const image = mountKnowledgeImageV5(bytes);
  const objectsById = new Map<string, KnowledgeObjectV1>();
  for (const object of image.objects) objectsById.set(object.id, object);
  v5ObjectsIndex.set(image, objectsById);
  const ids = new Set(objectsById.keys());
  const byId = new LazyHitMap(ids, (id) => {
    const object = objectsById.get(id);
    return object ? hitFromObject(object, 0) : undefined;
  });
  return {
    image: { kind: 'v5-image', stateRoot: image.stateRoot, commitDigest: image.commitDigest },
    bytes,
    v5: image,
    ids,
    byId,
  };
}

function retrieveV4(
  mounted: CortexMounted,
  pack: Pack,
  policy: CortexPolicyV1,
  maxCandidates: number,
  query: string,
  normalizedQuery: string,
  queryEmbedding?: Float32Array,
): CortexRetrieval {
  const rawAllowSemantic = Object.prototype.hasOwnProperty.call(policy, 'allowSemanticRerank')
    ? policy.allowSemanticRerank
    : undefined;
  if (rawAllowSemantic !== undefined && typeof rawAllowSemantic !== 'boolean') {
    throw new CortexError('CORTEX_POLICY_INVALID', 'allowSemanticRerank must be a boolean.', 'allowSemanticRerank');
  }
  const allowSemanticRerank = rawAllowSemantic === true;
  if (allowSemanticRerank && queryEmbedding && !pack.semantic) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Semantic rerank needs vectors already stored on the pack.', 'queryEmbedding');
  }
  const semantic = allowSemanticRerank && queryEmbedding
    ? { enabled: true as const, force: true, queryEmbedding, topN: maxCandidates }
    : { enabled: false as const };
  const result = queryWithReceipt(pack, query, {
    topK: maxCandidates,
    queryExpansion: { enabled: false },
    semantic,
  });
  const lazyById = mounted.byId instanceof LazyHitMap ? mounted.byId : undefined;
  const hits = result.hits.slice(0, maxCandidates).map((hit) => {
    if (lazyById) {
      const cached = lazyById.get(`block:${hit.blockId}`);
      if (cached) return { ...cached, score: roundScore(hit.score) };
    }
    return hitFromBlock(pack, hit.blockId, hit.score);
  });
  const receiptHit = result.receipt;
  return {
    hits,
    normalizedQuery,
    receipt: {
      kind: 'v4-receipt',
      replayHash: receiptHit.replayHash,
      packDigest: receiptHit.packDigest,
      normalizedQuery,
    },
    v4Receipt: receiptHit,
  };
}

function retrieveV5(
  mounted: CortexMounted,
  image: KnowledgeImageV5,
  maxCandidates: number,
  query: string,
  normalizedQuery: string,
): { hits: RetrievedHit[]; receipt: CortexQueryReceiptV1; normalizedQuery: string } {
  const limit = Math.min(maxCandidates, 1000);
  const result = queryKnowledgeImageV5(image, `FROM chunk SEARCH "${escapeEql(query)}" LIMIT ${limit}`);
  let objectsById = v5ObjectsIndex.get(image);
  if (!objectsById) {
    objectsById = new Map<string, KnowledgeObjectV1>();
    for (const object of image.objects) objectsById.set(object.id, object);
    v5ObjectsIndex.set(image, objectsById);
  }
  const lazyById = mounted.byId instanceof LazyHitMap ? mounted.byId : undefined;
  const hits = result.hits.map((hit, index) => {
    const object = objectsById.get(hit.objectId);
    if (!object) throw new CortexError('CORTEX_EVIDENCE_UNBOUND', `V5 hit ${hit.objectId} is not in the image.`, hit.objectId);
    const score = result.hits.length - index;
    if (lazyById) {
      const cached = lazyById.get(hit.objectId);
      if (cached) return { ...cached, score: roundScore(score) };
    }
    return hitFromObject(object, score);
  });
  return {
    hits,
    normalizedQuery,
    receipt: {
      kind: 'v5-result',
      planRoot: result.planRoot,
      resultRoot: result.resultRoot,
      stateRoot: result.stateRoot,
      normalizedQuery,
    },
  };
}

async function retrieveHost(
  mounted: CortexMounted,
  maxCandidates: number,
  query: string,
  normalizedQuery: string,
  retriever: CortexRetriever,
): Promise<{ hits: RetrievedHit[]; receipt: CortexQueryReceiptV1; normalizedQuery: string }> {
  const returned = await retriever({ query, limit: maxCandidates });
  if (
    !returned ||
    typeof returned !== 'object' ||
    Array.isArray(returned) ||
    !Object.prototype.hasOwnProperty.call(returned, 'hits') ||
    !Array.isArray(returned.hits)
  ) {
    throw new CortexError('CORTEX_EVIDENCE_UNBOUND', 'Host retriever did not return hits.', 'retriever');
  }
  const hits: RetrievedHit[] = [];
  const seen = new Set<string>();
  for (const hit of returned.hits) {
    if (hits.length >= maxCandidates) break;
    if (
      !hit ||
      typeof hit !== 'object' ||
      Array.isArray(hit) ||
      !Object.prototype.hasOwnProperty.call(hit, 'id') ||
      typeof hit.id !== 'string' ||
      seen.has(hit.id)
    ) continue;
    const known = mounted.byId.get(hit.id);
    if (!known) throw new CortexError('CORTEX_EVIDENCE_UNBOUND', `Retriever id ${hit.id} is not in the image.`, hit.id);
    seen.add(hit.id);
    const rawScore = Object.prototype.hasOwnProperty.call(hit, 'score') && typeof hit.score === 'number' ? hit.score : 0;
    hits.push({ ...known, score: roundScore(rawScore) });
  }
  const retrieverRoot = digest({
    ids: hits.map((hit) => hit.id),
    normalizedQuery,
    scores: hits.map((hit) => hit.score),
  });
  return {
    hits,
    normalizedQuery,
    receipt: { kind: 'host-retriever', retrieverRoot, normalizedQuery },
  };
}

function hitFromBlock(pack: Pack, blockId: number, score: number): RetrievedHit {
  const text = pack.blocks[blockId] ?? '';
  const source = pack.docIds?.[blockId];
  const hit: RetrievedHit = {
    id: `block:${blockId}`,
    score: roundScore(score),
    excerpt: truncateExcerpt(text, CORTEX_LIMITS.excerptChars),
    sourceDigest: `sha256-${sha256Hex(getTextEncoder().encode(`${source ?? ''}\n${text}`))}`,
  };
  if (source) hit.source = source;
  return hit;
}

function hitFromObject(object: KnowledgeObjectV1, score: number): RetrievedHit {
  const text = getTextDecoder().decode(object.bytes);
  const source =
    object.meta &&
    Object.prototype.hasOwnProperty.call(object.meta, 'source') &&
    typeof object.meta.source === 'string'
      ? object.meta.source
      : undefined;
  const hit: RetrievedHit = {
    id: object.id,
    score: roundScore(score),
    excerpt: truncateExcerpt(text, CORTEX_LIMITS.excerptChars),
    sourceDigest: `sha256-${sha256Hex(object.bytes)}`,
  };
  if (source) hit.source = source;
  return hit;
}

function truncateExcerpt(text: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  if (text.length <= maxChars) return text;
  const before = text.charCodeAt(maxChars - 1);
  const after = text.charCodeAt(maxChars);
  const splitsPair = before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? maxChars - 1 : maxChars);
}

function escapeEql(query: string): string {
  return query.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"');
}

function copyBytes(input: Uint8Array | ArrayBuffer): Uint8Array {
  if (input instanceof Uint8Array) return new Uint8Array(input);
  // A view over the caller's buffer would let later writes change a mounted
  // image, so ArrayBuffer inputs are copied too.
  if (input instanceof ArrayBuffer) return new Uint8Array(input.slice(0));
  throw new CortexError('CORTEX_IMAGE_INVALID', 'Image must be a Uint8Array or ArrayBuffer.', 'image');
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes);
  return copy.buffer;
}
