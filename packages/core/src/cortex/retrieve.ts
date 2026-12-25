import { digest } from '../experimental/kar/canonicalize.js';
import { isKnowledgeImageV5, mountKnowledgeImageV5, type KnowledgeImageV5, type KnowledgeObjectV1 } from '../knowledge_image_v5.js';
import { queryKnowledgeImageV5, type KnowledgeQueryPlanV1 } from '../knowledge_query_v5.js';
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
  if (mounted.v5) {
    const allowPartialMatch = Object.prototype.hasOwnProperty.call(policy, 'allowPartialMatch') && policy.allowPartialMatch === true;
    return retrieveV5(mounted.v5, maxCandidates, query, normalizedQuery, allowPartialMatch);
  }
  if (!mounted.pack) throw new CortexError('CORTEX_IMAGE_INVALID', 'No pack is mounted.', 'image');
  return retrieveV4(mounted.pack, policy, maxCandidates, query, normalizedQuery, queryEmbedding);
}

function mountV4(bytes: Uint8Array): CortexMounted {
  const pack = mountPackFromBuffer(asArrayBuffer(bytes));
  const byId = new Map<string, RetrievedHit>();
  for (let blockId = 0; blockId < pack.blocks.length; blockId++) {
    const hit = hitFromBlock(pack, blockId, 0);
    byId.set(hit.id, hit);
  }
  return {
    image: { kind: 'v4-pack', stateRoot: packDigest(pack) },
    bytes,
    pack,
    ids: new Set(byId.keys()),
    byId,
  };
}

function mountV5(bytes: Uint8Array): CortexMounted {
  const image = mountKnowledgeImageV5(bytes);
  const byId = new Map<string, RetrievedHit>();
  for (const object of image.objects) byId.set(object.id, hitFromObject(object, 0));
  return {
    image: { kind: 'v5-image', stateRoot: image.stateRoot, commitDigest: image.commitDigest },
    bytes,
    v5: image,
    ids: new Set(byId.keys()),
    byId,
  };
}

function retrieveV4(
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
  const hits = result.hits.slice(0, maxCandidates).map((hit) => hitFromBlock(pack, hit.blockId, hit.score));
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
  image: KnowledgeImageV5,
  maxCandidates: number,
  query: string,
  normalizedQuery: string,
  allowPartialMatch: boolean,
): { hits: RetrievedHit[]; receipt: CortexQueryReceiptV1; normalizedQuery: string } {
  const limit = Math.min(maxCandidates, 1000);
  let result = allowPartialMatch ? queryKnowledgeImageV5(image, topicWordPlan(query, limit)) : undefined;
  if (!result || result.hits.length === 0) {
    result = queryKnowledgeImageV5(image, `FROM chunk SEARCH "${escapeEql(query)}" LIMIT ${limit}`);
  }
  const count = result.hits.length;
  const hits = result.hits.map((hit, index) => {
    const object = image.objects.find((item) => item.id === hit.objectId);
    if (!object) throw new CortexError('CORTEX_EVIDENCE_UNBOUND', `V5 hit ${hit.objectId} is not in the image.`, hit.objectId);
    return hitFromObject(object, count - index);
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

/** Words that phrase a question. They say nothing about its topic. */
const QUESTION_WORDS = new Set(
  (
    'a about an and any are as at be by can could did do does for from had ' +
    'has have how i if in into is it its me my not of on or our should so ' +
    'than that the their them then there these they this those to was we ' +
    'were what when where which who why will with would you your'
  ).split(' '),
);
/** Each word is looked up in every chunk, so a long question or a foreign trace must not add more than this. */
const MAX_TOPIC_WORDS = 64;
/** Punctuation around a word, not marks inside it such as `node.js` or `c++`. */
const WORD_START = /^[([{"'\u2018\u201c\u00bf\u00a1]+/u;
const WORD_END = /[)\]}"'\u2019\u201d?!.,;:\u2026\u3001\u3002\uff01\uff0c\uff1a\uff1b\uff1f]+$/u;

/** "How do refunds work?" looks for `refunds` and `work`. Chunks with more of the words come first. */
function topicWordPlan(query: string, limit: number): KnowledgeQueryPlanV1 {
  // A refined query and a round of a foreign trace can be longer than a question.
  const words = truncateExcerpt(query, CORTEX_LIMITS.maxQuestionChars)
    .toLowerCase()
    .split(/\s+/u)
    .map((word) => word.replace(WORD_START, '').replace(WORD_END, ''))
    .filter((word) => word.length > 0);
  const topic = words.filter((word) => !QUESTION_WORDS.has(word));
  const terms = [...new Set(topic.length > 0 ? topic : words)]
    .slice(0, MAX_TOPIC_WORDS)
    .map((text) => ({ text, phrase: false }));
  return {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit,
    textQuery: { mode: 'partial', terms, rank: 'relevance' },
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
