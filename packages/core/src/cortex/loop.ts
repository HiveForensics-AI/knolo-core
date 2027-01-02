import {
  automaticSelection,
  citationsFor,
  statusForHits,
  toEvidence,
  validateSelection,
  validateSubquestions,
  validateSynthesis,
} from './adapter.js';
import { CortexError } from './errors.js';
import { evaluateCortexKar } from './kar.js';
import { normalizeCortexQuestion } from './policy.js';
import { cortexRoundQuery, normalizeCortexQuery, retrieveHits, type RetrievedHit } from './retrieve.js';
import { cortexQuestionDigest, sealCortexTrace } from './roots.js';
import { topicOfQuestion } from '../utils/question_topic.js';
import type { CortexSession } from './session.js';
import type {
  CortexAnswerV1,
  CortexEvidenceRefV1,
  CortexGapV1,
  CortexMode,
  CortexRoundV1,
  CortexTraceV1,
  KarResultRefV1,
} from './types.js';
import { CORTEX_MODES } from './types.js';

const MODEL_MODES = new Set<CortexMode>(['evidence_answer', 'compare_sources', 'prove_or_abstain']);
const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};
const ERROR_IS_ERROR = (Error as unknown as { isError?: (value: unknown) => boolean }).isError;

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== null && proto !== Object.prototype && Symbol.toStringTag in value) return false;
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    const tag = OBJECT_TO_STRING.call(value);
    if (tag !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try { DATA_VIEW_BYTE_LENGTH.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  if (WEAK_REF_DEREF) {
    try { WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET); return true; } catch { /* not FinalizationRegistry */ }
  }
  return false;
}

function isNonExoticRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !hasExoticBrand(value);
}

function assertInputObject(input: unknown, message: string): Record<string, unknown> {
  if (!isNonExoticRecord(input)) {
    throw new CortexError('CORTEX_POLICY_INVALID', message, 'input');
  }
  return input;
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function snapshotFloat32Array(value: unknown): Float32Array | null {
  if (!value || typeof value !== 'object') return null;
  if (!TYPED_ARRAY_TAG || !TYPED_ARRAY_BUFFER || !TYPED_ARRAY_BYTE_OFFSET || !TYPED_ARRAY_BYTE_LENGTH) {
    return null;
  }
  try {
    if (TYPED_ARRAY_TAG.call(value) !== 'Float32Array') return null;
    const buffer = TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET.call(value) as number;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH.call(value) as number;
    const backingLength =
      typeof SharedArrayBuffer === 'function' && SHARED_ARRAY_BUFFER_BYTE_LENGTH
        ? (() => {
            try {
              return ARRAY_BUFFER_BYTE_LENGTH!.call(buffer) as number;
            } catch {
              return SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(buffer) as number;
            }
          })()
        : (ARRAY_BUFFER_BYTE_LENGTH!.call(buffer) as number);
    if (
      typeof byteOffset !== 'number' ||
      typeof byteLength !== 'number' ||
      byteLength % Float32Array.BYTES_PER_ELEMENT !== 0 ||
      byteOffset + byteLength > backingLength
    ) {
      return null;
    }
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buffer) === true) return null;
      } catch {
        // SharedArrayBuffer does not have ArrayBuffer.prototype.detached.
      }
    }
    const view = new Float32Array(buffer, byteOffset, byteLength / Float32Array.BYTES_PER_ELEMENT);
    const copy = new Float32Array(view.length);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function validateQueryEmbedding(
  queryEmbedding: unknown,
  allowSemanticRerank: boolean,
): Float32Array | undefined {
  if (queryEmbedding === undefined) return undefined;
  const snapshot = snapshotFloat32Array(queryEmbedding);
  if (!snapshot) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'queryEmbedding must be a Float32Array.', 'queryEmbedding');
  }
  if (!allowSemanticRerank) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'queryEmbedding requires allowSemanticRerank.', 'queryEmbedding');
  }
  return snapshot;
}

export async function askCortex(
  session: CortexSession,
  input: { question: string; mode?: CortexMode; createdAt?: string; queryEmbedding?: Float32Array },
): Promise<CortexTraceV1> {
  const record = assertInputObject(input, 'Cortex ask input must be an object.');
  const question = normalizeCortexQuestion(ownField(record, 'question') as string);
  const modeInput = ownField(record, 'mode');
  const mode = (modeInput === undefined ? 'evidence_answer' : modeInput) as CortexMode;
  if (typeof mode !== 'string' || !CORTEX_MODES.includes(mode)) throw new CortexError('CORTEX_POLICY_INVALID', 'Unknown cortex mode.', 'mode');
  const createdAt = ownField(record, 'createdAt');
  if (createdAt !== undefined && (typeof createdAt !== 'string' || createdAt.length === 0 || createdAt.length > 64)) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'createdAt must be a short string supplied by the caller.', 'createdAt');
  }
  if (mode === 'prove_or_abstain' && (!session.kar || session.plan === undefined)) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'prove_or_abstain requires a bound graph and a plan.', 'kar');
  }
  if (MODEL_MODES.has(mode) && !session.model?.synthesizeAnswer && !session.policy.allowAbstain) {
    throw new CortexError('CORTEX_MODEL_REQUIRED', `${mode} requires a model adapter.`, 'model');
  }
  const queryEmbedding = validateQueryEmbedding(ownField(record, 'queryEmbedding'), session.policy.allowSemanticRerank);

  const subquestions = await planSubquestions(session, question, mode);
  const seen = new Set<string>();
  const known = new Set<string>();
  const rounds: CortexRoundV1[] = [];
  const chosen = new Map<string, RetrievedHit>();
  const queue = [...subquestions];

  while (queue.length > 0 && rounds.length < session.policy.maxRounds) {
    const query = await roundQueryOf(session, queue.shift() ?? '');
    const normalized = normalizeCortexQuery(query);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    const roundEmbedding = queryEmbedding ? Float32Array.prototype.slice.call(queryEmbedding) : undefined;
    const retrieved = await retrieveHits(session.mounted, session.policy, query, session.retriever, roundEmbedding);
    const before = known.size;
    for (const hit of retrieved.hits) known.add(hit.id);
    const selection = await selectRound(session, question, rounds.length + 1, query, retrieved.hits, mode);
    for (const hit of selection.selected) {
      if (!chosen.has(hit.id)) chosen.set(hit.id, hit);
    }
    rounds.push({
      round: rounds.length + 1,
      query,
      normalizedQuery: retrieved.normalizedQuery,
      lexicalHitIds: retrieved.hits.map((hit) => hit.id),
      selectedIds: selection.selected.map((hit) => hit.id),
      rejected: selection.rejected,
      reason: selection.reason,
      queryReceipt: retrieved.receipt,
    });
    // A stalled round stops refinement only. Later planned subquestions still run.
    if (known.size === before) continue;
    if (mode === 'find_relevant' || mode === 'coverage_review' || !session.model?.refineQuery) continue;
    if (rounds.length >= session.policy.maxRounds) break;
    const gaps = retrieved.hits.length === 0 ? [{ subquestion: query, reason: 'no-evidence' }] : [];
    const refined = await session.model.refineQuery({ question, gaps, previousQueries: [...seen] });
    const refinedQuery = isNonExoticRecord(refined) ? ownField(refined, 'query') : undefined;
    if (typeof refinedQuery !== 'string') {
      throw new CortexError('CORTEX_MODEL_UNBOUND', 'refineQuery must return a query.', 'model.refineQuery');
    }
    const next = refinedQuery.trim();
    const nextNormalized = next ? normalizeCortexQuery(next) : '';
    if (!nextNormalized || seen.has(nextNormalized)) continue;
    queue.unshift(next);
  }

  if (rounds.length === 0) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'The question produced no retrieval round.', 'question');
  }

  const selectedHits = capChosen(chosen, session.policy.maxEvidenceInAnswer);
  const selectedEvidence = toEvidence(selectedHits);
  const kar = mode === 'prove_or_abstain' || (mode === 'coverage_review' && session.kar && session.plan !== undefined)
    ? evaluateCortexKar(session, question)
    : undefined;
  const answer = await buildAnswer(session, mode, question, selectedEvidence, rounds, kar);
  return sealCortexTrace({
    format: 'knolo-cortex-trace-1',
    question,
    questionDigest: cortexQuestionDigest(question),
    image: session.image,
    policy: session.policy,
    rounds,
    selectedEvidence,
    ...(kar ? { karEvaluations: [kar], karPlan: session.plan } : {}),
    answer,
    ...(createdAt !== undefined ? { createdAt } : {}),
  });
}

export async function runCortexRetrievalRound(
  session: CortexSession,
  input: { query: string; round?: number; queryEmbedding?: Float32Array },
): Promise<CortexRoundV1> {
  const record = assertInputObject(input, 'Retrieval round input must be an object.');
  const rawQuery = ownField(record, 'query');
  if (typeof rawQuery !== 'string') {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Retrieval query must be a string.', 'query');
  }
  const roundInput = ownField(record, 'round');
  const round = roundInput === undefined ? 1 : roundInput;
  if (typeof round !== 'number' || !Number.isSafeInteger(round) || round < 1) {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Retrieval round must be a positive integer.', 'round');
  }
  const queryEmbedding = validateQueryEmbedding(ownField(record, 'queryEmbedding'), session.policy.allowSemanticRerank);
  const query = session.retriever ? rawQuery.trim() : cortexRoundQuery(session.mounted, rawQuery.trim());
  const retrieved = await retrieveHits(session.mounted, session.policy, query, session.retriever, queryEmbedding);
  const selection = automaticSelection(retrieved.hits, session.policy);
  return {
    round,
    query,
    normalizedQuery: retrieved.normalizedQuery,
    lexicalHitIds: retrieved.hits.map((hit) => hit.id),
    selectedIds: selection.selected.map((hit) => hit.id),
    rejected: selection.rejected,
    reason: selection.reason,
    queryReceipt: retrieved.receipt,
  };
}

async function planSubquestions(session: CortexSession, question: string, mode: CortexMode): Promise<string[]> {
  if (mode === 'find_relevant' || !session.model?.planQuestion) return [question];
  const planned = validateSubquestions(await session.model.planQuestion({ question, mode }), session.policy);
  return planned.length > 0 ? planned : [question];
}

/** The query that a round runs for a question of the user or of the model. */
async function roundQueryOf(session: CortexSession, question: string): Promise<string> {
  // A host retriever can understand the whole question.
  if (session.retriever) return question;
  const whole = cortexRoundQuery(session.mounted, question);
  const topic = cortexRoundQuery(session.mounted, topicOfQuestion(question));
  if (!session.mounted.v5 || topic === whole) return topic;
  // V5 hits have no order of relevance. When the topic finds more chunks than an
  // answer can hold, prefer the chunks that have the whole question.
  const { maxCandidatesPerRound, maxEvidenceInAnswer } = session.policy;
  const found = async (query: string) =>
    (await retrieveHits(session.mounted, session.policy, query, undefined)).hits.length;
  const byTopic = await found(topic);
  const keepsAll = byTopic < maxCandidatesPerRound && byTopic <= maxEvidenceInAnswer;
  return keepsAll || (await found(whole)) === 0 ? topic : whole;
}

async function selectRound(
  session: CortexSession,
  question: string,
  round: number,
  query: string,
  hits: RetrievedHit[],
  mode: CortexMode,
): Promise<{ selected: RetrievedHit[]; rejected: Array<{ id: string; reason: string }>; reason: string }> {
  if (mode === 'coverage_review' || mode === 'find_relevant' || !session.model?.selectEvidence) {
    return automaticSelection(hits, session.policy);
  }
  const output = await session.model.selectEvidence({
    question,
    round,
    query,
    hits: hits.map((hit) => ({ id: hit.id, score: hit.score, excerpt: hit.excerpt, ...(hit.source ? { source: hit.source } : {}) })),
  });
  return validateSelection(output, hits, session.policy);
}

function capChosen(chosen: Map<string, RetrievedHit>, cap: number): RetrievedHit[] {
  return [...chosen.values()]
    .sort((left, right) => right.score - left.score || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
    .slice(0, cap);
}

async function buildAnswer(
  session: CortexSession,
  mode: CortexMode,
  question: string,
  evidence: CortexEvidenceRefV1[],
  rounds: CortexRoundV1[],
  kar: KarResultRefV1 | undefined,
): Promise<CortexAnswerV1> {
  const gaps = gapFromRounds(rounds);
  if (mode === 'find_relevant') {
    return {
      status: statusForHits(evidence.length),
      text: '',
      claims: [],
      citations: [],
      gaps: evidence.length > 0 ? [] : [{ subquestion: question, reason: 'no-evidence' }],
    };
  }
  if (mode === 'coverage_review') {
    if (kar && kar.status !== 'SATISFIED') gaps.push({ subquestion: question, reason: kar.status });
    const missed = gaps.length;
    const status = evidence.length === 0 ? 'INSUFFICIENT_EVIDENCE' : missed > 0 ? 'PARTIAL' : 'ANSWERED';
    return { status, text: '', claims: [], citations: [], gaps };
  }
  if (mode === 'compare_sources') {
    const sources = new Set(evidence.map((item) => item.source ?? item.sourceDigest));
    if (sources.size < 2) {
      return {
        status: evidence.length === 0 ? 'INSUFFICIENT_EVIDENCE' : 'PARTIAL',
        text: '',
        claims: [],
        citations: [],
        gaps: [...gaps, { subquestion: question, reason: 'need-two-sources' }],
      };
    }
  }
  if (!session.model?.synthesizeAnswer) {
    const abstainGaps = [...gaps, { subquestion: question, reason: 'model-required' }];
    if (kar && kar.status !== 'SATISFIED') abstainGaps.push({ subquestion: question, reason: kar.status });
    return {
      status: 'INSUFFICIENT_EVIDENCE',
      text: '',
      claims: [],
      citations: citationsFor(evidence),
      gaps: abstainGaps,
    };
  }
  const drafted = validateSynthesis(await session.model.synthesizeAnswer({
    question,
    mode,
    evidence: evidence.map((item) => ({ id: item.id, excerpt: item.excerpt, ...(item.source ? { source: item.source } : {}) })),
  }), evidence, session.policy);
  const answerGaps = [...gaps, ...drafted.gaps];
  if (kar && kar.status !== 'SATISFIED') answerGaps.push({ subquestion: question, reason: kar.status });
  let status: CortexAnswerV1['status'] = 'ANSWERED';
  if (kar && kar.status !== 'SATISFIED') status = evidence.length > 0 ? 'PARTIAL' : 'INSUFFICIENT_EVIDENCE';
  if (mode === 'compare_sources') {
    const citedSources = new Set(drafted.citations.map((item) => {
      const found = evidence.find((entry) => entry.id === item.evidenceId);
      return found?.source ?? found?.sourceDigest ?? item.evidenceId;
    }));
    if (citedSources.size < 2) {
      status = 'PARTIAL';
      answerGaps.push({ subquestion: question, reason: 'need-two-sources' });
    }
  }
  if (evidence.length === 0) status = 'INSUFFICIENT_EVIDENCE';
  return { status, text: drafted.text, claims: drafted.claims, citations: drafted.citations, gaps: answerGaps };
}

function gapFromRounds(rounds: CortexRoundV1[]): CortexGapV1[] {
  return rounds.filter((round) => round.lexicalHitIds.length === 0).map((round) => ({ subquestion: round.query, reason: 'no-evidence' }));
}
