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
import { CORTEX_LIMITS, normalizeCortexQuestion } from './policy.js';
import {
  normalizeCortexQuery,
  retrieveHits,
  type RetrievedHit,
} from './retrieve.js';
import { cortexQuestionDigest, sealCortexTrace } from './roots.js';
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

const MODEL_MODES = new Set<CortexMode>([
  'evidence_answer',
  'compare_sources',
  'prove_or_abstain',
]);
const NOOP = (): void => {};
const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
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
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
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
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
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
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const SENTINEL_TARGET: object = {};

const NODE_UTIL_TYPES = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => {
            types?: {
              isNativeError?: (v: unknown) => boolean;
              isGeneratorObject?: (v: unknown) => boolean;
              isMapIterator?: (v: unknown) => boolean;
              isSetIterator?: (v: unknown) => boolean;
              isModuleNamespaceObject?: (v: unknown) => boolean;
              isExternal?: (v: unknown) => boolean;
              isArgumentsObject?: (v: unknown) => boolean;
            };
          };
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util')?.types
      : undefined;
  } catch {
    return undefined;
  }
})();

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function hasExoticBrand(value: object): boolean {
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    let proto = Object.getPrototypeOf(value);
    let depth = 0;
    while (proto !== null && proto !== Object.prototype) {
      depth += 1;
      if (depth > 8) return true;
      if (hasOwn(proto, Symbol.toStringTag)) return true;
      proto = Object.getPrototypeOf(proto);
    }
    if (REFLECT_APPLY(OBJECT_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    REFLECT_APPLY(DATE_VALUE_OF, value, []);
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
    REFLECT_APPLY(WEAK_MAP_HAS, value, [SENTINEL_TARGET]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [SENTINEL_TARGET]);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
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
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(DATA_VIEW_BYTE_LENGTH, value, []);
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
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_TARGET]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    URL_HREF,
    URL_SEARCH_PARAMS_TO_STRING,
    ABORT_SIGNAL_ABORTED,
    ABORT_CONTROLLER_SIGNAL,
    BLOB_SIZE,
    TEXT_ENCODER_ENCODING,
    TEXT_DECODER_ENCODING,
    DOM_EXCEPTION_NAME,
    BOOLEAN_VALUE_OF,
    NUMBER_VALUE_OF,
    STRING_VALUE_OF,
    SYMBOL_VALUE_OF,
    BIGINT_VALUE_OF,
  ]) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not exotic built-in */
    }
  }
  return false;
}

function isNonExoticRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function assertInputObject(
  input: unknown,
  message: string
): Record<string, unknown> {
  if (!isNonExoticRecord(input)) {
    throw new CortexError('CORTEX_POLICY_INVALID', message, 'input');
  }
  return input;
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function hasLoneSurrogateLoop(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function snapshotFloat32Array(value: unknown): Float32Array | null {
  if (!value || typeof value !== 'object') return null;
  if (
    !TYPED_ARRAY_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== 'Float32Array') {
      return null;
    }
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      value,
      []
    ) as ArrayBufferLike;
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      value,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      value,
      []
    ) as number;
    const backingLength =
      typeof SharedArrayBuffer === 'function' && SHARED_ARRAY_BUFFER_BYTE_LENGTH
        ? (() => {
            try {
              return REFLECT_APPLY(
                ARRAY_BUFFER_BYTE_LENGTH!,
                buffer,
                []
              ) as number;
            } catch {
              return REFLECT_APPLY(
                SHARED_ARRAY_BUFFER_BYTE_LENGTH,
                buffer,
                []
              ) as number;
            }
          })()
        : (REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH!, buffer, []) as number);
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
        if (REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true) {
          return null;
        }
      } catch {
        // SharedArrayBuffer does not have ArrayBuffer.prototype.detached.
      }
    }
    const view = new Float32Array(
      buffer,
      byteOffset,
      byteLength / Float32Array.BYTES_PER_ELEMENT
    );
    const copy = new Float32Array(view.length);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function validateQueryEmbedding(
  queryEmbedding: unknown,
  allowSemanticRerank: boolean
): Float32Array | undefined {
  if (queryEmbedding === undefined) return undefined;
  const snapshot = snapshotFloat32Array(queryEmbedding);
  if (!snapshot) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'queryEmbedding must be a Float32Array.',
      'queryEmbedding'
    );
  }
  if (!allowSemanticRerank) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'queryEmbedding requires allowSemanticRerank.',
      'queryEmbedding'
    );
  }
  return snapshot;
}

export async function askCortex(
  session: CortexSession,
  input: {
    question: string;
    mode?: CortexMode;
    createdAt?: string;
    queryEmbedding?: Float32Array;
  }
): Promise<CortexTraceV1> {
  const record = assertInputObject(
    input,
    'Cortex ask input must be an object.'
  );
  const question = normalizeCortexQuestion(
    ownField(record, 'question') as string
  );
  const modeInput = ownField(record, 'mode');
  const mode = (
    modeInput === undefined ? 'evidence_answer' : modeInput
  ) as CortexMode;
  if (typeof mode !== 'string' || !CORTEX_MODES.includes(mode))
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Unknown cortex mode.',
      'mode'
    );
  const createdAt = ownField(record, 'createdAt');
  if (
    createdAt !== undefined &&
    (typeof createdAt !== 'string' ||
      createdAt.length === 0 ||
      createdAt.length > 64)
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'createdAt must be a short string supplied by the caller.',
      'createdAt'
    );
  }
  if (
    mode === 'prove_or_abstain' &&
    (!session.kar || session.plan === undefined)
  ) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'prove_or_abstain requires a bound graph and a plan.',
      'kar'
    );
  }
  if (
    MODEL_MODES.has(mode) &&
    !session.model?.synthesizeAnswer &&
    !session.policy.allowAbstain
  ) {
    throw new CortexError(
      'CORTEX_MODEL_REQUIRED',
      `${mode} requires a model adapter.`,
      'model'
    );
  }
  const queryEmbedding = validateQueryEmbedding(
    ownField(record, 'queryEmbedding'),
    session.policy.allowSemanticRerank
  );

  const subquestions = await planSubquestions(session, question, mode);
  const seen = new Set<string>();
  const known = new Set<string>();
  const rounds: CortexRoundV1[] = [];
  const chosen = new Map<string, RetrievedHit>();
  const queue = [...subquestions];

  while (queue.length > 0 && rounds.length < session.policy.maxRounds) {
    const query = queue.shift() ?? '';
    const normalized = normalizeCortexQuery(query);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    const roundEmbedding = queryEmbedding
      ? Float32Array.prototype.slice.call(queryEmbedding)
      : undefined;
    const retrieved = await retrieveHits(
      session.mounted,
      session.policy,
      query,
      session.retriever,
      roundEmbedding
    );
    const before = known.size;
    for (const hit of retrieved.hits) known.add(hit.id);
    const selection = await selectRound(
      session,
      question,
      rounds.length + 1,
      query,
      retrieved.hits,
      mode
    );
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
    if (
      mode === 'find_relevant' ||
      mode === 'coverage_review' ||
      !session.model?.refineQuery
    )
      continue;
    if (rounds.length >= session.policy.maxRounds) break;
    const gaps =
      retrieved.hits.length === 0
        ? [{ subquestion: query, reason: 'no-evidence' }]
        : [];
    const refined = await session.model.refineQuery({
      question,
      gaps,
      previousQueries: [...seen],
    });
    let refinedQuery: unknown;
    try {
      refinedQuery = isNonExoticRecord(refined)
        ? ownField(refined, 'query')
        : undefined;
    } catch {
      refinedQuery = undefined;
    }
    if (typeof refinedQuery !== 'string') {
      throw new CortexError(
        'CORTEX_MODEL_UNBOUND',
        'refineQuery must return a query.',
        'model.refineQuery'
      );
    }
    const next = refinedQuery.trim();
    const nextNormalized = next ? normalizeCortexQuery(next) : '';
    if (!nextNormalized || seen.has(nextNormalized)) continue;
    queue.unshift(next);
  }

  if (rounds.length === 0) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'The question produced no retrieval round.',
      'question'
    );
  }

  const selectedHits = capChosen(chosen, session.policy.maxEvidenceInAnswer);
  const selectedEvidence = toEvidence(selectedHits);
  const kar =
    mode === 'prove_or_abstain' ||
    (mode === 'coverage_review' && session.kar && session.plan !== undefined)
      ? evaluateCortexKar(session, question)
      : undefined;
  const answer = await buildAnswer(
    session,
    mode,
    question,
    selectedEvidence,
    rounds,
    kar
  );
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
  input: { query: string; round?: number; queryEmbedding?: Float32Array }
): Promise<CortexRoundV1> {
  let sessionPolicy: CortexSession['policy'];
  let sessionMounted: CortexSession['mounted'];
  let sessionRetriever: CortexSession['retriever'];
  let allowSemanticRerank: boolean;
  try {
    if (!isNonExoticRecord(session)) {
      throw new Error('Invalid Cortex session.');
    }
    sessionPolicy = session.policy;
    sessionMounted = session.mounted;
    sessionRetriever = session.retriever;
    if (
      !isNonExoticRecord(sessionPolicy) ||
      !isNonExoticRecord(sessionMounted)
    ) {
      throw new Error('Invalid Cortex session state.');
    }
    allowSemanticRerank = Boolean(sessionPolicy.allowSemanticRerank);
  } catch (error) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Cortex session must be valid.',
      'session',
      error
    );
  }
  const record = assertInputObject(
    input,
    'Retrieval round input must be an object.'
  );
  let rawQuery: unknown;
  let roundInput: unknown;
  let rawEmbedding: unknown;
  try {
    rawQuery = ownField(record, 'query');
    roundInput = ownField(record, 'round');
    rawEmbedding = ownField(record, 'queryEmbedding');
  } catch (error) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Retrieval round input fields could not be read.',
      'input',
      error
    );
  }
  if (
    typeof rawQuery !== 'string' ||
    rawQuery.includes('\u0000') ||
    hasLoneSurrogateLoop(rawQuery)
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Retrieval query must be a valid UTF-16 string without NUL bytes.',
      'query'
    );
  }
  const query = rawQuery.trim();
  if (query.length === 0 || query.length > CORTEX_LIMITS.maxQuestionChars) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Retrieval query is empty or exceeds the maximum length.',
      'query'
    );
  }
  const round = roundInput === undefined ? 1 : roundInput;
  if (
    typeof round !== 'number' ||
    !Number.isSafeInteger(round) ||
    Object.is(round, -0) ||
    round < 1 ||
    round > CORTEX_LIMITS.maxRounds
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `Retrieval round must be an integer from 1 to ${CORTEX_LIMITS.maxRounds}.`,
      'round'
    );
  }
  const queryEmbedding = validateQueryEmbedding(
    rawEmbedding,
    allowSemanticRerank
  );
  const retrieved = await retrieveHits(
    sessionMounted,
    sessionPolicy,
    query,
    sessionRetriever,
    queryEmbedding
  );
  const selection = automaticSelection(retrieved.hits, sessionPolicy);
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

async function planSubquestions(
  session: CortexSession,
  question: string,
  mode: CortexMode
): Promise<string[]> {
  if (mode === 'find_relevant' || !session.model?.planQuestion)
    return [question];
  const planned = validateSubquestions(
    await session.model.planQuestion({ question, mode }),
    session.policy
  );
  return planned.length > 0 ? planned : [question];
}

async function selectRound(
  session: CortexSession,
  question: string,
  round: number,
  query: string,
  hits: RetrievedHit[],
  mode: CortexMode
): Promise<{
  selected: RetrievedHit[];
  rejected: Array<{ id: string; reason: string }>;
  reason: string;
}> {
  if (
    mode === 'coverage_review' ||
    mode === 'find_relevant' ||
    !session.model?.selectEvidence
  ) {
    return automaticSelection(hits, session.policy);
  }
  const output = await session.model.selectEvidence({
    question,
    round,
    query,
    hits: hits.map((hit) => ({
      id: hit.id,
      score: hit.score,
      excerpt: hit.excerpt,
      ...(hit.source ? { source: hit.source } : {}),
    })),
  });
  return validateSelection(output, hits, session.policy);
}

function capChosen(
  chosen: Map<string, RetrievedHit>,
  cap: number
): RetrievedHit[] {
  return [...chosen.values()]
    .sort(
      (left, right) =>
        right.score - left.score ||
        (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
    )
    .slice(0, cap);
}

async function buildAnswer(
  session: CortexSession,
  mode: CortexMode,
  question: string,
  evidence: CortexEvidenceRefV1[],
  rounds: CortexRoundV1[],
  kar: KarResultRefV1 | undefined
): Promise<CortexAnswerV1> {
  const gaps = gapFromRounds(rounds);
  if (mode === 'find_relevant') {
    return {
      status: statusForHits(evidence.length),
      text: '',
      claims: [],
      citations: [],
      gaps:
        evidence.length > 0
          ? []
          : [{ subquestion: question, reason: 'no-evidence' }],
    };
  }
  if (mode === 'coverage_review') {
    if (kar && kar.status !== 'SATISFIED')
      gaps.push({ subquestion: question, reason: kar.status });
    const missed = gaps.length;
    const status =
      evidence.length === 0
        ? 'INSUFFICIENT_EVIDENCE'
        : missed > 0
          ? 'PARTIAL'
          : 'ANSWERED';
    return { status, text: '', claims: [], citations: [], gaps };
  }
  if (mode === 'compare_sources') {
    const sources = new Set(
      evidence.map((item) => item.source ?? item.sourceDigest)
    );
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
    const abstainGaps = [
      ...gaps,
      { subquestion: question, reason: 'model-required' },
    ];
    if (kar && kar.status !== 'SATISFIED')
      abstainGaps.push({ subquestion: question, reason: kar.status });
    return {
      status: 'INSUFFICIENT_EVIDENCE',
      text: '',
      claims: [],
      citations: citationsFor(evidence),
      gaps: abstainGaps,
    };
  }
  const drafted = validateSynthesis(
    await session.model.synthesizeAnswer({
      question,
      mode,
      evidence: evidence.map((item) => ({
        id: item.id,
        excerpt: item.excerpt,
        ...(item.source ? { source: item.source } : {}),
      })),
    }),
    evidence,
    session.policy
  );
  const answerGaps = [...gaps, ...drafted.gaps];
  if (kar && kar.status !== 'SATISFIED')
    answerGaps.push({ subquestion: question, reason: kar.status });
  let status: CortexAnswerV1['status'] = 'ANSWERED';
  if (kar && kar.status !== 'SATISFIED')
    status = evidence.length > 0 ? 'PARTIAL' : 'INSUFFICIENT_EVIDENCE';
  if (mode === 'compare_sources') {
    const citedSources = new Set(
      drafted.citations.map((item) => {
        const found = evidence.find((entry) => entry.id === item.evidenceId);
        return found?.source ?? found?.sourceDigest ?? item.evidenceId;
      })
    );
    if (citedSources.size < 2) {
      status = 'PARTIAL';
      answerGaps.push({ subquestion: question, reason: 'need-two-sources' });
    }
  }
  if (evidence.length === 0) status = 'INSUFFICIENT_EVIDENCE';
  return {
    status,
    text: drafted.text,
    claims: drafted.claims,
    citations: drafted.citations,
    gaps: answerGaps,
  };
}

function gapFromRounds(rounds: CortexRoundV1[]): CortexGapV1[] {
  return rounds
    .filter((round) => round.lexicalHitIds.length === 0)
    .map((round) => ({ subquestion: round.query, reason: 'no-evidence' }));
}
