import { CortexError } from './errors.js';
import { CORTEX_LIMITS } from './policy.js';
import { normalizeCortexQuery } from './retrieve.js';
import { cortexAnswerRoot, cortexEvidenceRoot, cortexQuestionDigest, cortexTraceRoot } from './roots.js';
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

const DIGEST_RE = /^sha256-[0-9a-f]{64}$/;
const MAX_JSON_DEPTH = 128;

const TRACE_KEYS = [
  'format',
  'question',
  'questionDigest',
  'image',
  'policy',
  'rounds',
  'selectedEvidence',
  'karEvaluations',
  'karPlan',
  'answer',
  'receipt',
] as const;
const IMAGE_KEYS = ['kind', 'stateRoot', 'commitDigest', 'knowledgeRoot'] as const;
const POLICY_KEYS = [
  'maxRounds',
  'maxCandidatesPerRound',
  'maxEvidenceInAnswer',
  'requireCitations',
  'allowSemanticRerank',
  'allowAbstain',
] as const;
const ROUND_KEYS = [
  'round',
  'query',
  'normalizedQuery',
  'lexicalHitIds',
  'selectedIds',
  'rejected',
  'reason',
  'queryReceipt',
] as const;
const REJECTED_KEYS = ['id', 'reason'] as const;
const V4_RECEIPT_KEYS = ['kind', 'replayHash', 'packDigest', 'normalizedQuery'] as const;
const V5_RECEIPT_KEYS = ['kind', 'planRoot', 'resultRoot', 'stateRoot', 'normalizedQuery'] as const;
const HOST_RECEIPT_KEYS = ['kind', 'retrieverRoot', 'normalizedQuery'] as const;
const EVIDENCE_KEYS = ['id', 'score', 'source', 'excerpt', 'sourceDigest'] as const;
const ANSWER_KEYS = ['status', 'text', 'claims', 'citations', 'gaps'] as const;
const CLAIM_KEYS = ['text', 'evidenceIds'] as const;
const CITATION_KEYS = ['evidenceId', 'excerpt'] as const;
const GAP_KEYS = ['subquestion', 'reason'] as const;
const KAR_REF_KEYS = ['proposition', 'status', 'karRoot', 'evidenceSetRoot', 'planDigest'] as const;
const RECEIPT_KEYS = ['traceRoot', 'answerRoot', 'evidenceRoot', 'createdAt'] as const;

export function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isStrictJsonValue(value: unknown, maxDepth = MAX_JSON_DEPTH): boolean {
  const active = new Set<object>();
  const walk = (node: unknown, depth: number): boolean => {
    if (node === null || typeof node === 'boolean' || typeof node === 'string') return true;
    if (typeof node === 'number') return Number.isFinite(node) && !Object.is(node, -0);
    if (typeof node !== 'object') return false;
    if (depth >= maxDepth || active.has(node)) return false;
    if (Array.isArray(node)) {
      if (Object.keys(node).length !== node.length) return false;
      active.add(node);
      for (let index = 0; index < node.length; index += 1) {
        const desc = Object.getOwnPropertyDescriptor(node, index);
        if (!desc || !('value' in desc) || !walk(desc.value, depth + 1)) {
          active.delete(node);
          return false;
        }
      }
      active.delete(node);
      return true;
    }
    if (!isPlainObject(node)) return false;
    active.add(node);
    for (const key of Object.keys(node)) {
      const desc = Object.getOwnPropertyDescriptor(node, key);
      if (!desc || !('value' in desc) || !walk(desc.value, depth + 1)) {
        active.delete(node);
        return false;
      }
    }
    active.delete(node);
    return true;
  };
  return walk(value, 0);
}

function assertOnlyKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  path: string,
  code: 'CORTEX_TRACE_INVALID' | 'CORTEX_RECEIPT_MISMATCH' = 'CORTEX_TRACE_INVALID',
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      throw new CortexError(code, `Unexpected field ${key}.`, path);
    }
  }
}

function isDigest(value: unknown): value is string {
  return typeof value === 'string' && DIGEST_RE.test(value);
}

export function validateCortexTrace(input: unknown): CortexTraceV1 {
  if (!isPlainObject(input) || !isStrictJsonValue(input)) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Cortex trace must be a valid JSON object.', 'trace');
  }
  assertOnlyKeys(input, TRACE_KEYS, 'trace');
  const trace = input as unknown as CortexTraceV1;
  if (trace.format !== CORTEX_TRACE_FORMAT) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Unsupported cortex trace format.', 'format');
  }
  if (
    typeof trace.question !== 'string'
    || trace.question.length === 0
    || trace.question.length > CORTEX_LIMITS.maxQuestionChars
    || trace.question.trim().replace(/\s+/gu, ' ') !== trace.question
  ) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace question is missing, unnormalized, or too long.', 'question');
  }
  if (!isDigest(trace.questionDigest) || trace.questionDigest !== cortexQuestionDigest(trace.question)) {
    throw new CortexError('CORTEX_ROOT_MISMATCH', 'questionDigest does not match the question.', 'questionDigest');
  }
  const image = readImage(trace.image);
  const policy = readPolicy(trace.policy);
  const rounds = readRounds(trace.rounds, policy);
  const selected = readEvidence(trace.selectedEvidence, policy);
  const selectedByRound = new Set(rounds.flatMap((round) => round.selectedIds));
  for (const item of selected) {
    if (!selectedByRound.has(item.id)) {
      throw new CortexError('CORTEX_EVIDENCE_UNBOUND', `Evidence ${item.id} was not selected by a round.`, 'selectedEvidence');
    }
  }
  const answer = readAnswer(trace.answer, selected, policy);
  const karEvaluations = trace.karEvaluations === undefined ? undefined : readKarRefs(trace.karEvaluations);
  if (!isPlainObject(trace.receipt)) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace receipt is missing.', 'receipt');
  }
  assertOnlyKeys(trace.receipt as unknown as Record<string, unknown>, RECEIPT_KEYS, 'receipt');
  if (trace.receipt.createdAt !== undefined && !isCreatedAt(trace.receipt.createdAt)) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'createdAt must be a short string.', 'receipt.createdAt');
  }
  if (!isDigest(trace.receipt.answerRoot) || !isDigest(trace.receipt.evidenceRoot) || !isDigest(trace.receipt.traceRoot)) {
    throw new CortexError('CORTEX_ROOT_MISMATCH', 'Trace receipt digests are invalid.', 'receipt');
  }
  const answerRoot = cortexAnswerRoot(answer);
  const evidenceRoot = cortexEvidenceRoot(selected);
  const traceRoot = cortexTraceRoot({
    questionDigest: trace.questionDigest,
    image,
    policy,
    rounds,
    selectedIds: selected.map((item) => item.id),
    karEvaluations,
    karPlan: trace.karPlan,
    answerRoot,
    evidenceRoot,
  });
  if (trace.receipt.answerRoot !== answerRoot || trace.receipt.evidenceRoot !== evidenceRoot || trace.receipt.traceRoot !== traceRoot) {
    throw new CortexError('CORTEX_ROOT_MISMATCH', 'Trace roots do not match the trace body.', 'receipt');
  }
  return trace;
}

function readImage(image: CortexImageIdentity): CortexImageIdentity {
  if (!isPlainObject(image)) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace image identity is invalid.', 'image');
  }
  assertOnlyKeys(image, IMAGE_KEYS, 'image');
  if ((image.kind !== 'v4-pack' && image.kind !== 'v5-image') || !isDigest(image.stateRoot)) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace image identity is invalid.', 'image');
  }
  const out: CortexImageIdentity = { kind: image.kind, stateRoot: image.stateRoot };
  if (image.commitDigest !== undefined) {
    if (!isDigest(image.commitDigest)) throw new CortexError('CORTEX_TRACE_INVALID', 'commitDigest is invalid.', 'image.commitDigest');
    out.commitDigest = image.commitDigest;
  }
  if (image.knowledgeRoot !== undefined) {
    if (!isDigest(image.knowledgeRoot)) throw new CortexError('CORTEX_TRACE_INVALID', 'knowledgeRoot is invalid.', 'image.knowledgeRoot');
    out.knowledgeRoot = image.knowledgeRoot;
  }
  return out;
}

function readPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  if (!isPlainObject(policy)) throw new CortexError('CORTEX_TRACE_INVALID', 'Trace policy is missing.', 'policy');
  assertOnlyKeys(policy, POLICY_KEYS, 'policy');
  const fields: Array<keyof CortexPolicyV1> = [
    'maxRounds',
    'maxCandidatesPerRound',
    'maxEvidenceInAnswer',
    'requireCitations',
    'allowSemanticRerank',
    'allowAbstain',
  ];
  for (const field of fields) {
    if (policy[field] === undefined) throw new CortexError('CORTEX_TRACE_INVALID', `Policy field ${field} is missing.`, `policy.${field}`);
  }
  if (!Number.isInteger(policy.maxRounds) || (policy.maxRounds as number) < 1 || (policy.maxRounds as number) > CORTEX_LIMITS.maxRounds) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace policy maxRounds is outside the hard cap.', 'policy.maxRounds');
  }
  if (!Number.isInteger(policy.maxCandidatesPerRound) || (policy.maxCandidatesPerRound as number) < 1 || (policy.maxCandidatesPerRound as number) > CORTEX_LIMITS.maxCandidatesPerRound) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace policy maxCandidatesPerRound is outside the hard cap.', 'policy.maxCandidatesPerRound');
  }
  if (!Number.isInteger(policy.maxEvidenceInAnswer) || (policy.maxEvidenceInAnswer as number) < 1 || (policy.maxEvidenceInAnswer as number) > CORTEX_LIMITS.maxEvidenceInAnswer) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace policy maxEvidenceInAnswer is outside the hard cap.', 'policy.maxEvidenceInAnswer');
  }
  if (typeof policy.requireCitations !== 'boolean' || typeof policy.allowSemanticRerank !== 'boolean' || typeof policy.allowAbstain !== 'boolean') {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace policy booleans are invalid.', 'policy');
  }
  return {
    maxRounds: policy.maxRounds as number,
    maxCandidatesPerRound: policy.maxCandidatesPerRound as number,
    maxEvidenceInAnswer: policy.maxEvidenceInAnswer as number,
    requireCitations: policy.requireCitations,
    allowSemanticRerank: policy.allowSemanticRerank,
    allowAbstain: policy.allowAbstain,
  };
}

function readRounds(rounds: CortexRoundV1[], policy: CortexPolicyV1): CortexRoundV1[] {
  if (!Array.isArray(rounds) || rounds.length < 1 || rounds.length > policy.maxRounds) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Trace rounds are missing or over the policy cap.', 'rounds');
  }
  return rounds.map((round, index) => {
    if (!isPlainObject(round)) throw new CortexError('CORTEX_TRACE_INVALID', 'Round must be an object.', `rounds.${index}`);
    assertOnlyKeys(round, ROUND_KEYS, `rounds.${index}`);
    const typed = round as unknown as CortexRoundV1;
    if (typed.round !== index + 1) throw new CortexError('CORTEX_TRACE_INVALID', 'Round numbers must start at 1.', `rounds.${index}.round`);
    if (
      typeof typed.query !== 'string'
      || typed.query.length === 0
      || typed.query.length > CORTEX_LIMITS.maxQuestionChars
      || typeof typed.normalizedQuery !== 'string'
      || typed.normalizedQuery.length === 0
      || typed.normalizedQuery !== normalizeCortexQuery(typed.query)
      || typeof typed.reason !== 'string'
      || typed.reason.length > CORTEX_LIMITS.maxReasonChars
    ) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Round query fields are invalid.', `rounds.${index}`);
    }
    if (
      !Array.isArray(typed.lexicalHitIds)
      || typed.lexicalHitIds.length > policy.maxCandidatesPerRound
      || typed.lexicalHitIds.some((id) => typeof id !== 'string' || id.length === 0)
    ) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Round hits exceed the candidate cap or contain invalid ids.', `rounds.${index}.lexicalHitIds`);
    }
    const hits = new Set(typed.lexicalHitIds);
    if (hits.size !== typed.lexicalHitIds.length) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Round hits must be unique.', `rounds.${index}.lexicalHitIds`);
    }
    if (!Array.isArray(typed.selectedIds) || typed.selectedIds.length > policy.maxEvidenceInAnswer) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Round selected ids exceed the answer cap.', `rounds.${index}.selectedIds`);
    }
    const selectedSet = new Set<string>();
    for (const id of typed.selectedIds) {
      if (typeof id !== 'string' || !hits.has(id)) {
        throw new CortexError('CORTEX_EVIDENCE_UNBOUND', 'A selected id is not in that round.', `rounds.${index}.selectedIds`);
      }
      if (selectedSet.has(id)) {
        throw new CortexError('CORTEX_TRACE_INVALID', 'Round selected ids must be unique.', `rounds.${index}.selectedIds`);
      }
      selectedSet.add(id);
    }
    if (!Array.isArray(typed.rejected) || typed.rejected.length > policy.maxCandidatesPerRound) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Rejected evidence is invalid.', `rounds.${index}.rejected`);
    }
    const rejectedSet = new Set<string>();
    for (const item of typed.rejected) {
      if (!isPlainObject(item)) {
        throw new CortexError('CORTEX_TRACE_INVALID', 'Rejected evidence is invalid.', `rounds.${index}.rejected`);
      }
      assertOnlyKeys(item, REJECTED_KEYS, `rounds.${index}.rejected`);
      if (
        typeof item.id !== 'string'
        || !hits.has(item.id)
        || selectedSet.has(item.id)
        || rejectedSet.has(item.id)
        || typeof item.reason !== 'string'
        || item.reason.length > CORTEX_LIMITS.maxReasonChars
      ) {
        throw new CortexError('CORTEX_TRACE_INVALID', 'Rejected evidence is invalid.', `rounds.${index}.rejected`);
      }
      rejectedSet.add(item.id);
    }
    readReceipt(typed.queryReceipt, typed.normalizedQuery);
    return typed;
  });
}

function readReceipt(receipt: CortexQueryReceiptV1, normalizedQuery: string): void {
  if (!isPlainObject(receipt) || receipt.normalizedQuery !== normalizedQuery) {
    throw new CortexError('CORTEX_RECEIPT_MISMATCH', 'Round receipt does not match the normalized query.', 'queryReceipt');
  }
  if (receipt.kind === 'v4-receipt') {
    assertOnlyKeys(receipt, V4_RECEIPT_KEYS, 'queryReceipt', 'CORTEX_RECEIPT_MISMATCH');
    if (!isDigest(receipt.replayHash) || !isDigest(receipt.packDigest)) {
      throw new CortexError('CORTEX_RECEIPT_MISMATCH', 'V4 retrieval receipt is incomplete.', 'queryReceipt');
    }
    return;
  }
  if (receipt.kind === 'v5-result') {
    assertOnlyKeys(receipt, V5_RECEIPT_KEYS, 'queryReceipt', 'CORTEX_RECEIPT_MISMATCH');
    if (!isDigest(receipt.planRoot) || !isDigest(receipt.resultRoot) || !isDigest(receipt.stateRoot)) {
      throw new CortexError('CORTEX_RECEIPT_MISMATCH', 'V5 retrieval receipt is incomplete.', 'queryReceipt');
    }
    return;
  }
  if (receipt.kind === 'host-retriever') {
    assertOnlyKeys(receipt, HOST_RECEIPT_KEYS, 'queryReceipt', 'CORTEX_RECEIPT_MISMATCH');
    if (!isDigest(receipt.retrieverRoot)) {
      throw new CortexError('CORTEX_RECEIPT_MISMATCH', 'Host retriever receipt is incomplete.', 'queryReceipt');
    }
    return;
  }
  throw new CortexError('CORTEX_RECEIPT_MISMATCH', 'Unknown retrieval receipt kind.', 'queryReceipt');
}

function readEvidence(evidence: CortexEvidenceRefV1[], policy: CortexPolicyV1): CortexEvidenceRefV1[] {
  if (!Array.isArray(evidence) || evidence.length > policy.maxEvidenceInAnswer) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Selected evidence exceeds the answer cap.', 'selectedEvidence');
  }
  const ids = new Set<string>();
  for (const item of evidence) {
    if (!isPlainObject(item)) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Selected evidence is incomplete.', 'selectedEvidence');
    }
    assertOnlyKeys(item, EVIDENCE_KEYS, 'selectedEvidence');
    if (
      typeof item.id !== 'string'
      || item.id.length === 0
      || typeof item.excerpt !== 'string'
      || !isDigest(item.sourceDigest)
      || typeof item.score !== 'number'
      || !Number.isFinite(item.score)
    ) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Selected evidence is incomplete.', 'selectedEvidence');
    }
    if (ids.has(item.id)) throw new CortexError('CORTEX_TRACE_INVALID', 'Selected evidence ids must be unique.', 'selectedEvidence');
    if (item.source !== undefined && (typeof item.source !== 'string' || item.source.length === 0)) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Evidence source must be a non-empty string.', 'selectedEvidence');
    }
    if (item.excerpt.length > CORTEX_LIMITS.excerptChars) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Evidence excerpt exceeds 500 characters.', 'selectedEvidence');
    }
    ids.add(item.id);
  }
  return evidence;
}

function readAnswer(answer: CortexAnswerV1, evidence: CortexEvidenceRefV1[], policy: CortexPolicyV1): CortexAnswerV1 {
  if (!isPlainObject(answer)) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Answer status or text is invalid.', 'answer');
  }
  assertOnlyKeys(answer, ANSWER_KEYS, 'answer');
  const typed = answer as unknown as CortexAnswerV1;
  if (!CORTEX_ANSWER_STATUSES.includes(typed.status) || typeof typed.text !== 'string') {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Answer status or text is invalid.', 'answer');
  }
  if (typed.text.length > CORTEX_LIMITS.maxAnswerChars) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Answer text exceeds 8000 characters.', 'answer.text');
  }
  if (evidence.length === 0 && typed.status === 'ANSWERED') {
    throw new CortexError('CORTEX_TRACE_INVALID', 'An answer with no selected evidence cannot have status ANSWERED.', 'answer.status');
  }
  const ids = new Set(evidence.map((item) => item.id));
  const excerpts = new Map(evidence.map((item) => [item.id, item.excerpt]));
  if (!Array.isArray(typed.claims) || !Array.isArray(typed.citations) || !Array.isArray(typed.gaps)) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Answer claims, citations, or gaps are missing.', 'answer');
  }
  for (const claim of typed.claims) {
    if (!isPlainObject(claim)) {
      throw new CortexError('CORTEX_EVIDENCE_UNBOUND', 'A claim cites evidence that was not selected.', 'answer.claims');
    }
    assertOnlyKeys(claim, CLAIM_KEYS, 'answer.claims');
    if (
      typeof claim.text !== 'string'
      || claim.text.length > CORTEX_LIMITS.maxAnswerChars
      || !Array.isArray(claim.evidenceIds)
    ) {
      throw new CortexError('CORTEX_EVIDENCE_UNBOUND', 'A claim cites evidence that was not selected.', 'answer.claims');
    }
    const seenClaimIds = new Set<string>();
    for (const id of claim.evidenceIds) {
      if (typeof id !== 'string' || !ids.has(id)) {
        throw new CortexError('CORTEX_EVIDENCE_UNBOUND', 'A claim cites evidence that was not selected.', 'answer.claims');
      }
      if (seenClaimIds.has(id)) {
        throw new CortexError('CORTEX_TRACE_INVALID', 'Claim evidence ids must be unique.', 'answer.claims');
      }
      seenClaimIds.add(id);
    }
  }
  const seenCitations = new Set<string>();
  for (const citation of typed.citations) {
    if (!isPlainObject(citation)) {
      throw new CortexError('CORTEX_EVIDENCE_UNBOUND', 'A citation does not match selected evidence.', 'answer.citations');
    }
    assertOnlyKeys(citation, CITATION_KEYS, 'answer.citations');
    if (typeof citation.evidenceId !== 'string' || !ids.has(citation.evidenceId) || citation.excerpt !== excerpts.get(citation.evidenceId)) {
      throw new CortexError('CORTEX_EVIDENCE_UNBOUND', 'A citation does not match selected evidence.', 'answer.citations');
    }
    if (seenCitations.has(citation.evidenceId)) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'Answer citations must be unique.', 'answer.citations');
    }
    seenCitations.add(citation.evidenceId);
  }
  for (const gap of typed.gaps) {
    if (!isPlainObject(gap)) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'A gap is incomplete.', 'answer.gaps');
    }
    assertOnlyKeys(gap, GAP_KEYS, 'answer.gaps');
    if (
      typeof gap.subquestion !== 'string'
      || gap.subquestion.length > CORTEX_LIMITS.maxQuestionChars
      || typeof gap.reason !== 'string'
      || gap.reason.length > CORTEX_LIMITS.maxReasonChars
    ) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'A gap is incomplete.', 'answer.gaps');
    }
  }
  const cites = typed.text.length > 0 || typed.claims.length > 0;
  if (policy.requireCitations && cites && typed.citations.length === 0) {
    throw new CortexError('CORTEX_TRACE_INVALID', 'Citations are required for this answer.', 'answer.citations');
  }
  return typed;
}

function readKarRefs(value: KarResultRefV1[]): KarResultRefV1[] {
  if (!Array.isArray(value)) throw new CortexError('CORTEX_TRACE_INVALID', 'karEvaluations must be an array.', 'karEvaluations');
  for (const ref of value) {
    if (!isPlainObject(ref)) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'A KAR reference is incomplete.', 'karEvaluations');
    }
    assertOnlyKeys(ref, KAR_REF_KEYS, 'karEvaluations');
    if (
      typeof ref.proposition !== 'string'
      || ref.proposition.length === 0
      || typeof ref.status !== 'string'
      || ref.status.length === 0
      || !isDigest(ref.karRoot)
      || !isDigest(ref.evidenceSetRoot)
      || !isDigest(ref.planDigest)
    ) {
      throw new CortexError('CORTEX_TRACE_INVALID', 'A KAR reference is incomplete.', 'karEvaluations');
    }
  }
  return value;
}

function isCreatedAt(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}
