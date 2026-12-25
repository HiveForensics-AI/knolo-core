import type { Pack } from './pack.runtime.js';
import type { QueryOptions, QueryWithPlanResult } from './query.js';
import { queryWithPlan } from './query.js';
import { createPackFingerprint } from './semantic/sidecar.js';
import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';
import { normalize, tokenize } from './tokenize.js';

export type ReceiptDecision = 'answer' | 'clarify' | 'abstain';
export type EvidenceSpan = {
  blockId: number;
  source?: string;
  start: number;
  end: number;
  text: string;
};
export type QueryReceipt = {
  version: 'receipt-v1';
  packDigest: string;
  manifestDigest?: string;
  engine: 'knolo-core';
  analyzer?: { id: string; digest: string };
  normalizedQuery: string;
  plan: QueryWithPlanResult['plan'];
  hits: Array<{
    blockId: number;
    score: number;
    source?: string;
    namespace?: string;
    lexicalScore?: number;
    semanticScore?: number;
    blendedScore?: number;
    sourceDigest?: string;
    spans: EvidenceSpan[];
  }>;
  answerability: number;
  decision: ReceiptDecision;
  reasons: string[];
  replayHash: string;
  verified: boolean;
};

export type ReceiptOptions = QueryOptions & {
  policy?: { minAnswerability?: number; onEmpty?: ReceiptDecision };
};

export function queryWithReceipt(
  pack: Pack,
  query: string,
  options: ReceiptOptions = {}
): { hits: QueryWithPlanResult['hits']; receipt: QueryReceipt } {
  const { policy, ...queryOptions } = options;
  const result = queryWithPlan(pack, query, queryOptions);
  const answerability = calculateAnswerability(result.hits);
  const threshold = policy?.minAnswerability ?? 0.35;
  const decision: ReceiptDecision =
    result.hits.length === 0
      ? (policy?.onEmpty ?? 'abstain')
      : answerability >= threshold
        ? 'answer'
        : 'clarify';
  const reasons =
    result.hits.length === 0
      ? ['no-grounded-candidates']
      : decision === 'clarify'
        ? ['low-answerability']
        : [];
  const hits = result.hits.map((hit) => ({
    blockId: hit.blockId,
    score: hit.score,
    source: hit.source,
    namespace: hit.namespace,
    lexicalScore: hit.evidence?.lexicalScore,
    semanticScore: hit.evidence?.semanticScore,
    blendedScore: hit.evidence?.blendedScore,
    sourceDigest: sourceDigest(pack, hit.blockId),
    spans: [makeEvidenceSpan(pack, hit.blockId, query)],
  }));
  const partial = {
    version: 'receipt-v1' as const,
    packDigest: packDigest(pack),
    manifestDigest: pack.meta.manifestDigest,
    engine: 'knolo-core' as const,
    analyzer: result.plan.analyzer,
    normalizedQuery: normalize(query).replace(/\s+/g, ' ').trim(),
    plan: result.plan,
    hits,
    answerability,
    decision,
    reasons,
  };
  const replayHash = `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(partial)))}`;
  return {
    hits: result.hits,
    receipt: { ...partial, replayHash, verified: true },
  };
}

export function verifyReceipt(receipt: QueryReceipt, pack: Pack): void {
  if (
    !receipt ||
    typeof receipt !== 'object' ||
    Array.isArray(receipt) ||
    !own(receipt, 'version') ||
    receipt.version !== 'receipt-v1'
  ) {
    throw new Error('Unsupported receipt version.');
  }
  const expectedPackDigest = packDigest(pack);
  if (
    !own(receipt, 'packDigest') ||
    receipt.packDigest !== expectedPackDigest
  ) {
    throw new Error(
      `Receipt pack digest mismatch: expected ${expectedPackDigest}, got ${receipt.packDigest}.`
    );
  }
  if (
    own(receipt, 'manifestDigest') &&
    receipt.manifestDigest !== undefined &&
    receipt.manifestDigest !== pack.meta.manifestDigest
  ) {
    throw new Error('Receipt manifest digest mismatch.');
  }
  if (!own(receipt, 'hits') || !Array.isArray(receipt.hits)) {
    throw new Error('Receipt hits must be an array.');
  }
  for (let i = 0; i < receipt.hits.length; i += 1) {
    if (!own(receipt.hits, i)) {
      throw new Error('Receipt hits must not be sparse.');
    }
    const hit = receipt.hits[i];
    if (!hit || typeof hit !== 'object' || Array.isArray(hit)) {
      throw new Error('Receipt hit must be an object.');
    }
    if (
      !own(hit, 'blockId') ||
      !isNonNegativeSafeInt(hit.blockId) ||
      hit.blockId >= pack.blocks.length
    ) {
      throw new Error(
        `Receipt references invalid block ${String(hit.blockId)}.`
      );
    }
    if (
      !own(hit, 'sourceDigest') ||
      hit.sourceDigest !== sourceDigest(pack, hit.blockId)
    ) {
      throw new Error(
        `Receipt source digest mismatch for block ${hit.blockId}.`
      );
    }
    if (!own(hit, 'spans') || !Array.isArray(hit.spans)) {
      throw new Error(
        `Receipt spans must be an array for block ${hit.blockId}.`
      );
    }
    const block = pack.blocks[hit.blockId];
    for (let j = 0; j < hit.spans.length; j += 1) {
      if (!own(hit.spans, j)) {
        throw new Error(
          `Receipt evidence span mismatch for block ${hit.blockId}.`
        );
      }
      const span = hit.spans[j];
      if (
        !span ||
        typeof span !== 'object' ||
        Array.isArray(span) ||
        !own(span, 'start') ||
        !own(span, 'end') ||
        !own(span, 'text') ||
        !isNonNegativeSafeInt(span.start) ||
        !isNonNegativeSafeInt(span.end) ||
        span.end < span.start ||
        span.end > block.length ||
        typeof span.text !== 'string' ||
        span.text !== block.slice(span.start, span.end)
      ) {
        throw new Error(
          `Receipt evidence span mismatch for block ${hit.blockId}.`
        );
      }
    }
  }
  const { replayHash, verified, ...partial } = receipt;
  const expected = `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(partial)))}`;
  if (!own(receipt, 'replayHash') || replayHash !== expected) {
    throw new Error('Receipt replay hash mismatch.');
  }
  void verified;
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

export function packDigest(pack: Pack): string {
  // Use the mounted retrieval state rather than trusting the container's
  // stored digest. Packs are mutable in memory, and receipts must not remain
  // valid after postings, chunks, metadata, or other retrieval inputs change.
  const retrievalState = {
    meta: { ...pack.meta, packDigest: undefined },
    blocks: pack.blocks,
    headings: pack.headings ?? [],
    docIds: pack.docIds ?? [],
    namespaces: pack.namespaces ?? [],
    blockTokenLens: pack.blockTokenLens ?? [],
    chunks: pack.chunks ?? [],
    lexicon: Array.from(pack.lexicon.entries()),
    postings: Array.from(pack.postings),
    semantic: pack.semantic
      ? {
          ...pack.semantic,
          vecs: Array.from(pack.semantic.vecs),
          scales: pack.semantic.scales
            ? Array.from(pack.semantic.scales)
            : undefined,
        }
      : null,
    claimGraph: pack.claimGraph ?? null,
  };
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(retrievalState)))}`;
}

function sourceDigest(pack: Pack, blockId: number): string {
  return `sha256-${sha256Hex(getTextEncoder().encode(`${pack.docIds?.[blockId] ?? ''}\n${pack.blocks[blockId] ?? ''}`))}`;
}
function calculateAnswerability(hits: Array<{ score: number }>): number {
  if (!hits.length) return 0;
  const top = Math.max(0, hits[0].score);
  return Math.max(0, Math.min(1, top / (top + 1)));
}
function makeEvidenceSpan(
  pack: Pack,
  blockId: number,
  query: string
): EvidenceSpan {
  const text = pack.blocks[blockId] ?? '';
  // Locate the span in the original text, token by token. Searching a
  // lowercased copy misplaces offsets when lowercasing changes length
  // (e.g. 'İ' -> 'i̇') and misses terms the tokenizer folds (e.g. a
  // 'cafe' query against 'café'), so compare normalized tokens instead
  // and keep the offsets of the token as it appears in the block.
  const terms = [...new Set(tokenize(query).map((token) => token.term))];
  const wanted = new Set(terms);
  const firstByTerm = new Map<string, { start: number; end: number }>();
  for (const match of text.matchAll(/[\p{L}\p{N}\p{M}-]+/gu)) {
    for (const token of tokenize(match[0])) {
      if (wanted.has(token.term) && !firstByTerm.has(token.term)) {
        firstByTerm.set(token.term, {
          start: match.index,
          end: match.index + match[0].length,
        });
      }
    }
    if (firstByTerm.size === wanted.size) break;
  }
  for (const term of terms) {
    const span = firstByTerm.get(term);
    if (span) {
      return {
        blockId,
        source: pack.docIds?.[blockId] ?? undefined,
        start: span.start,
        end: span.end,
        text: text.slice(span.start, span.end),
      };
    }
  }
  return {
    blockId,
    source: pack.docIds?.[blockId] ?? undefined,
    start: 0,
    end: text.length,
    text,
  };
}
