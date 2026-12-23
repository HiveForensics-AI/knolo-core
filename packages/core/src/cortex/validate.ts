import { CortexError } from './errors.js';
import { CORTEX_LIMITS } from './policy.js';
import {
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexQuestionDigest,
  cortexTraceRoot,
} from './roots.js';
import {
  CORTEX_ANSWER_STATUSES,
  CORTEX_TRACE_FORMAT,
  type CortexAnswerV1,
  type CortexEvidenceRefV1,
  type CortexImageIdentity,
  type CortexPolicyV1,
  type CortexQueryReceiptV1,
  type CortexRoundV1,
  type CortexTraceV1,
  type KarResultRefV1,
} from './types.js';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownField<T = unknown>(obj: unknown, key: string): T | undefined {
  if (!isPlainRecord(obj)) return undefined;
  return Object.prototype.hasOwnProperty.call(obj, key)
    ? (obj[key] as T)
    : undefined;
}

export function validateCortexTrace(input: unknown): CortexTraceV1 {
  if (!isPlainRecord(input)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Cortex trace must be an object.',
      'trace'
    );
  }
  const trace = input as unknown as CortexTraceV1;
  if (ownField(trace, 'format') !== CORTEX_TRACE_FORMAT) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Unsupported cortex trace format.',
      'format'
    );
  }
  const question = ownField(trace, 'question');
  if (
    typeof question !== 'string' ||
    question.length === 0 ||
    question.length > CORTEX_LIMITS.maxQuestionChars
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace question is missing or too long.',
      'question'
    );
  }
  const questionDigest = ownField(trace, 'questionDigest');
  if (questionDigest !== cortexQuestionDigest(question)) {
    throw new CortexError(
      'CORTEX_ROOT_MISMATCH',
      'questionDigest does not match the question.',
      'questionDigest'
    );
  }
  const image = readImage(ownField(trace, 'image') as CortexImageIdentity);
  const policy = readPolicy(ownField(trace, 'policy') as CortexPolicyV1);
  const rounds = readRounds(
    ownField(trace, 'rounds') as CortexRoundV1[],
    policy
  );
  const selected = readEvidence(
    ownField(trace, 'selectedEvidence') as CortexEvidenceRefV1[],
    policy
  );
  const selectedByRound = new Set(rounds.flatMap((round) => round.selectedIds));
  for (const item of selected) {
    if (!selectedByRound.has(item.id)) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        `Evidence ${item.id} was not selected by a round.`,
        'selectedEvidence'
      );
    }
  }
  const answer = readAnswer(
    ownField(trace, 'answer') as CortexAnswerV1,
    selected,
    policy
  );
  const rawKarEvaluations = ownField(trace, 'karEvaluations');
  const karEvaluations =
    rawKarEvaluations === undefined
      ? undefined
      : readKarRefs(rawKarEvaluations as KarResultRefV1[]);
  const receipt = ownField<Record<string, unknown>>(trace, 'receipt');
  const createdAt = ownField(receipt, 'createdAt');
  if (createdAt !== undefined && !isCreatedAt(createdAt as string)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'createdAt must be a short string.',
      'receipt.createdAt'
    );
  }
  const answerRoot = cortexAnswerRoot(answer);
  const evidenceRoot = cortexEvidenceRoot(selected);
  const traceRoot = cortexTraceRoot({
    questionDigest: questionDigest as string,
    image,
    policy,
    rounds,
    selectedIds: selected.map((item) => item.id),
    karEvaluations,
    karPlan: ownField(trace, 'karPlan'),
    answerRoot,
    evidenceRoot,
  });
  if (
    ownField(receipt, 'answerRoot') !== answerRoot ||
    ownField(receipt, 'evidenceRoot') !== evidenceRoot ||
    ownField(receipt, 'traceRoot') !== traceRoot
  ) {
    throw new CortexError(
      'CORTEX_ROOT_MISMATCH',
      'Trace roots do not match the trace body.',
      'receipt'
    );
  }
  return trace;
}

function readImage(image: CortexImageIdentity): CortexImageIdentity {
  const kind = ownField(image, 'kind');
  const stateRoot = ownField(image, 'stateRoot');
  if (
    (kind !== 'v4-pack' && kind !== 'v5-image') ||
    typeof stateRoot !== 'string' ||
    !stateRoot.startsWith('sha256-')
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace image identity is invalid.',
      'image'
    );
  }
  const out: CortexImageIdentity = { kind, stateRoot };
  const commitDigest = ownField(image, 'commitDigest');
  if (commitDigest !== undefined) {
    if (typeof commitDigest !== 'string')
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'commitDigest is invalid.',
        'image.commitDigest'
      );
    out.commitDigest = commitDigest;
  }
  const knowledgeRoot = ownField(image, 'knowledgeRoot');
  if (knowledgeRoot !== undefined) {
    if (typeof knowledgeRoot !== 'string')
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'knowledgeRoot is invalid.',
        'image.knowledgeRoot'
      );
    out.knowledgeRoot = knowledgeRoot;
  }
  return out;
}

function readPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  if (!isPlainRecord(policy))
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace policy is missing.',
      'policy'
    );
  const maxRounds = ownField(policy, 'maxRounds');
  const maxCandidatesPerRound = ownField(policy, 'maxCandidatesPerRound');
  const maxEvidenceInAnswer = ownField(policy, 'maxEvidenceInAnswer');
  const requireCitations = ownField(policy, 'requireCitations');
  const allowSemanticRerank = ownField(policy, 'allowSemanticRerank');
  const allowAbstain = ownField(policy, 'allowAbstain');
  const entries: Array<[keyof CortexPolicyV1, unknown]> = [
    ['maxRounds', maxRounds],
    ['maxCandidatesPerRound', maxCandidatesPerRound],
    ['maxEvidenceInAnswer', maxEvidenceInAnswer],
    ['requireCitations', requireCitations],
    ['allowSemanticRerank', allowSemanticRerank],
    ['allowAbstain', allowAbstain],
  ];
  for (const [field, val] of entries) {
    if (val === undefined)
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `Policy field ${field} is missing.`,
        `policy.${field}`
      );
  }
  if (
    typeof maxRounds !== 'number' ||
    !Number.isInteger(maxRounds) ||
    maxRounds < 1 ||
    maxRounds > CORTEX_LIMITS.maxRounds
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace policy maxRounds is outside the hard cap.',
      'policy.maxRounds'
    );
  }
  if (
    typeof maxCandidatesPerRound !== 'number' ||
    !Number.isInteger(maxCandidatesPerRound) ||
    maxCandidatesPerRound < 1 ||
    maxCandidatesPerRound > CORTEX_LIMITS.maxCandidatesPerRound
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace policy maxCandidatesPerRound is outside the hard cap.',
      'policy.maxCandidatesPerRound'
    );
  }
  if (
    typeof maxEvidenceInAnswer !== 'number' ||
    !Number.isInteger(maxEvidenceInAnswer) ||
    maxEvidenceInAnswer < 1 ||
    maxEvidenceInAnswer > CORTEX_LIMITS.maxEvidenceInAnswer
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace policy maxEvidenceInAnswer is outside the hard cap.',
      'policy.maxEvidenceInAnswer'
    );
  }
  if (
    typeof requireCitations !== 'boolean' ||
    typeof allowSemanticRerank !== 'boolean' ||
    typeof allowAbstain !== 'boolean'
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace policy booleans are invalid.',
      'policy'
    );
  }
  return {
    maxRounds,
    maxCandidatesPerRound,
    maxEvidenceInAnswer,
    requireCitations,
    allowSemanticRerank,
    allowAbstain,
  };
}

function readRounds(
  rounds: CortexRoundV1[],
  policy: CortexPolicyV1
): CortexRoundV1[] {
  if (
    !Array.isArray(rounds) ||
    rounds.length < 1 ||
    rounds.length > policy.maxRounds
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace rounds are missing or over the policy cap.',
      'rounds'
    );
  }
  return rounds.map((round, index) => {
    if (!round || round.round !== index + 1)
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Round numbers must start at 1.',
        `rounds.${index}.round`
      );
    if (
      typeof round.query !== 'string' ||
      typeof round.normalizedQuery !== 'string' ||
      typeof round.reason !== 'string'
    ) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Round query fields are invalid.',
        `rounds.${index}`
      );
    }
    if (
      !Array.isArray(round.lexicalHitIds) ||
      round.lexicalHitIds.length > policy.maxCandidatesPerRound
    ) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Round hits exceed the candidate cap.',
        `rounds.${index}.lexicalHitIds`
      );
    }
    if (new Set(round.lexicalHitIds).size !== round.lexicalHitIds.length) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Round hits must be unique.',
        `rounds.${index}.lexicalHitIds`
      );
    }
    const hits = new Set(round.lexicalHitIds);
    if (
      !Array.isArray(round.selectedIds) ||
      round.selectedIds.some((id) => !hits.has(id))
    ) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A selected id is not in that round.',
        `rounds.${index}.selectedIds`
      );
    }
    if (
      !Array.isArray(round.rejected) ||
      round.rejected.some(
        (item) => !hits.has(item?.id) || typeof item.reason !== 'string'
      )
    ) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Rejected evidence is invalid.',
        `rounds.${index}.rejected`
      );
    }
    readReceipt(round.queryReceipt, round.normalizedQuery);
    return round;
  });
}

function readReceipt(
  receipt: CortexQueryReceiptV1,
  normalizedQuery: string
): void {
  if (!receipt || receipt.normalizedQuery !== normalizedQuery) {
    throw new CortexError(
      'CORTEX_RECEIPT_MISMATCH',
      'Round receipt does not match the normalized query.',
      'queryReceipt'
    );
  }
  if (receipt.kind === 'v4-receipt') {
    if (
      typeof receipt.replayHash !== 'string' ||
      typeof receipt.packDigest !== 'string'
    ) {
      throw new CortexError(
        'CORTEX_RECEIPT_MISMATCH',
        'V4 retrieval receipt is incomplete.',
        'queryReceipt'
      );
    }
    return;
  }
  if (receipt.kind === 'v5-result') {
    if (
      typeof receipt.planRoot !== 'string' ||
      typeof receipt.resultRoot !== 'string' ||
      typeof receipt.stateRoot !== 'string'
    ) {
      throw new CortexError(
        'CORTEX_RECEIPT_MISMATCH',
        'V5 retrieval receipt is incomplete.',
        'queryReceipt'
      );
    }
    return;
  }
  if (receipt.kind === 'host-retriever') {
    if (typeof receipt.retrieverRoot !== 'string') {
      throw new CortexError(
        'CORTEX_RECEIPT_MISMATCH',
        'Host retriever receipt is incomplete.',
        'queryReceipt'
      );
    }
    return;
  }
  throw new CortexError(
    'CORTEX_RECEIPT_MISMATCH',
    'Unknown retrieval receipt kind.',
    'queryReceipt'
  );
}

function readEvidence(
  evidence: CortexEvidenceRefV1[],
  policy: CortexPolicyV1
): CortexEvidenceRefV1[] {
  const items = snapshotDense(
    evidence,
    'selectedEvidence',
    policy.maxEvidenceInAnswer,
    'Selected evidence exceeds the answer cap.'
  );
  const ids = new Set<string>();
  const out: CortexEvidenceRefV1[] = [];
  for (const item of items) {
    if (!isPlainRecord(item)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Selected evidence is incomplete.',
        'selectedEvidence'
      );
    }
    const id = ownField(item, 'id');
    const excerpt = ownField(item, 'excerpt');
    const sourceDigest = ownField(item, 'sourceDigest');
    const score = ownField(item, 'score');
    const source = ownField(item, 'source');
    if (
      typeof id !== 'string' ||
      typeof excerpt !== 'string' ||
      typeof sourceDigest !== 'string' ||
      typeof score !== 'number' ||
      !Number.isFinite(score) ||
      Object.is(score, -0)
    ) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Selected evidence is incomplete.',
        'selectedEvidence'
      );
    }
    if (ids.has(id))
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Selected evidence ids must be unique.',
        'selectedEvidence'
      );
    if (source !== undefined && typeof source !== 'string') {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Evidence source must be a string.',
        'selectedEvidence'
      );
    }
    if (excerpt.length > CORTEX_LIMITS.excerptChars) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Evidence excerpt exceeds 500 characters.',
        'selectedEvidence'
      );
    }
    ids.add(id);
    const clean: CortexEvidenceRefV1 = { id, excerpt, sourceDigest, score };
    if (source !== undefined) clean.source = source;
    out.push(clean);
  }
  return out;
}

function readAnswer(
  answer: CortexAnswerV1,
  evidence: CortexEvidenceRefV1[],
  policy: CortexPolicyV1
): CortexAnswerV1 {
  if (!isPlainRecord(answer)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Answer status or text is invalid.',
      'answer'
    );
  }
  const status = ownField(answer, 'status');
  const text = ownField(answer, 'text');
  const rawClaims = ownField(answer, 'claims');
  const rawCitations = ownField(answer, 'citations');
  const rawGaps = ownField(answer, 'gaps');
  if (
    typeof status !== 'string' ||
    !(CORTEX_ANSWER_STATUSES as readonly string[]).includes(status) ||
    typeof text !== 'string'
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Answer status or text is invalid.',
      'answer'
    );
  }
  if (text.length > CORTEX_LIMITS.maxAnswerChars) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Answer text exceeds 8000 characters.',
      'answer.text'
    );
  }
  const ids = new Set(evidence.map((item) => item.id));
  const excerpts = new Map(evidence.map((item) => [item.id, item.excerpt]));
  const claimsList = snapshotDense(
    rawClaims,
    'answer.claims',
    CORTEX_LIMITS.maxAnswerChars,
    'Answer claims, citations, or gaps are missing.'
  );
  const citationsList = snapshotDense(
    rawCitations,
    'answer.citations',
    CORTEX_LIMITS.maxAnswerChars,
    'Answer claims, citations, or gaps are missing.'
  );
  const gapsList = snapshotDense(
    rawGaps,
    'answer.gaps',
    CORTEX_LIMITS.maxAnswerChars,
    'Answer claims, citations, or gaps are missing.'
  );
  const claims: CortexAnswerV1['claims'] = [];
  for (const claim of claimsList) {
    if (!isPlainRecord(claim)) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A claim cites evidence that was not selected.',
        'answer.claims'
      );
    }
    const claimText = ownField(claim, 'text');
    const rawEvIds = ownField(claim, 'evidenceIds');
    if (typeof claimText !== 'string' || !ARRAY_IS_ARRAY(rawEvIds)) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A claim cites evidence that was not selected.',
        'answer.claims'
      );
    }
    const evIds = snapshotDense(
      rawEvIds,
      'answer.claims',
      CORTEX_LIMITS.maxEvidenceInAnswer,
      'A claim cites evidence that was not selected.'
    );
    const cleanEvIds: string[] = [];
    for (const id of evIds) {
      if (typeof id !== 'string' || !ids.has(id)) {
        throw new CortexError(
          'CORTEX_EVIDENCE_UNBOUND',
          'A claim cites evidence that was not selected.',
          'answer.claims'
        );
      }
      cleanEvIds.push(id);
    }
    claims.push({ text: claimText, evidenceIds: cleanEvIds });
  }
  const citations: CortexAnswerV1['citations'] = [];
  for (const citation of citationsList) {
    if (!isPlainRecord(citation)) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A citation does not match selected evidence.',
        'answer.citations'
      );
    }
    const evidenceId = ownField(citation, 'evidenceId');
    const excerpt = ownField(citation, 'excerpt');
    if (
      typeof evidenceId !== 'string' ||
      !ids.has(evidenceId) ||
      excerpt !== excerpts.get(evidenceId)
    ) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A citation does not match selected evidence.',
        'answer.citations'
      );
    }
    citations.push({ evidenceId, excerpt: excerpt as string });
  }
  const gaps: CortexAnswerV1['gaps'] = [];
  for (const gap of gapsList) {
    if (!isPlainRecord(gap)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'A gap is incomplete.',
        'answer.gaps'
      );
    }
    const subquestion = ownField(gap, 'subquestion');
    const reason = ownField(gap, 'reason');
    if (typeof subquestion !== 'string' || typeof reason !== 'string') {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'A gap is incomplete.',
        'answer.gaps'
      );
    }
    gaps.push({ subquestion, reason });
  }
  const cites = text.length > 0 || claims.length > 0;
  if (policy.requireCitations && cites && citations.length === 0) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Citations are required for this answer.',
      'answer.citations'
    );
  }
  return {
    status: status as CortexAnswerV1['status'],
    text,
    claims,
    citations,
    gaps,
  };
}

function readKarRefs(value: KarResultRefV1[]): KarResultRefV1[] {
  const list = snapshotDense(
    value,
    'karEvaluations',
    CORTEX_LIMITS.maxAnswerChars,
    'karEvaluations must be an array.'
  );
  const out: KarResultRefV1[] = [];
  for (const ref of list) {
    if (!isPlainRecord(ref)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'A KAR reference is incomplete.',
        'karEvaluations'
      );
    }
    const proposition = ownField(ref, 'proposition');
    const status = ownField(ref, 'status');
    const karRoot = ownField(ref, 'karRoot');
    const evidenceSetRoot = ownField(ref, 'evidenceSetRoot');
    const planDigest = ownField(ref, 'planDigest');
    if (
      typeof proposition !== 'string' ||
      typeof status !== 'string' ||
      typeof karRoot !== 'string' ||
      typeof evidenceSetRoot !== 'string' ||
      typeof planDigest !== 'string'
    ) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'A KAR reference is incomplete.',
        'karEvaluations'
      );
    }
    out.push({ proposition, status, karRoot, evidenceSetRoot, planDigest });
  }
  return out;
}

function isCreatedAt(value: string): boolean {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 64 &&
    !value.includes('\u0000') &&
    !hasLoneSurrogate(value)
  );
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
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
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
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
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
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
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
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
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function snapshotDense(
  value: unknown,
  path: string,
  maxLen: number,
  message: string
): unknown[] {
  if (!ARRAY_IS_ARRAY(value)) {
    throw new CortexError('CORTEX_TRACE_INVALID', message, path);
  }
  const len = value.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > maxLen ||
    Object.keys(value).length < len
  ) {
    throw new CortexError('CORTEX_TRACE_INVALID', message, path);
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Trace arrays must not be sparse.',
        path
      );
    }
    const item = value[i];
    if (value.length !== len) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Trace array mutated during validation.',
        path
      );
    }
    out.push(item);
  }
  return out;
}

function hasLoneSurrogate(value: string): boolean {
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
