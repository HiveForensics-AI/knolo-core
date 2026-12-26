import { digest } from '../experimental/kar/canonicalize.js';
import type {
  CortexAnswerV1,
  CortexEvidenceRefV1,
  CortexImageIdentity,
  CortexPolicyV1,
  CortexRoundV1,
  CortexTraceV1,
  KarResultRefV1,
} from './types.js';
import { CORTEX_TRACE_FORMAT } from './types.js';

export function cortexQuestionDigest(question: string): string {
  return digest(question);
}

export function cortexEvidenceRoot(evidence: readonly CortexEvidenceRefV1[]): string {
  return digest(
    evidence.map((item) => ({
      excerpt: item.excerpt,
      id: item.id,
      score: item.score,
      source: item.source ?? '',
      sourceDigest: item.sourceDigest,
    })),
  );
}

export function cortexAnswerRoot(answer: CortexAnswerV1): string {
  return digest({
    citations: answer.citations.map((item) => ({ evidenceId: item.evidenceId, excerpt: item.excerpt })),
    claims: answer.claims.map((item) => ({ evidenceIds: [...item.evidenceIds], text: item.text })),
    gaps: answer.gaps.map((item) => ({ reason: item.reason, subquestion: item.subquestion })),
    status: answer.status,
    text: answer.text,
  });
}

function canonicalImageIdentity(image: CortexImageIdentity): CortexImageIdentity {
  const out: CortexImageIdentity = {
    kind: image.kind,
    stateRoot: image.stateRoot,
  };
  if (Object.prototype.hasOwnProperty.call(image, 'commitDigest') && image.commitDigest !== undefined) {
    out.commitDigest = image.commitDigest;
  }
  if (Object.prototype.hasOwnProperty.call(image, 'knowledgeRoot') && image.knowledgeRoot !== undefined) {
    out.knowledgeRoot = image.knowledgeRoot;
  }
  return out;
}

function canonicalPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) return policy;
  const proto = Object.getPrototypeOf(policy);
  if (proto !== Object.prototype && proto !== null) return policy;
  const out: Record<string, unknown> = {};
  const keys = [
    'maxRounds',
    'maxCandidatesPerRound',
    'maxEvidenceInAnswer',
    'requireCitations',
    'allowSemanticRerank',
    'allowAbstain',
  ] as const;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(policy, key) && policy[key] !== undefined) {
      out[key] = policy[key];
    }
  }
  return out as unknown as CortexPolicyV1;
}

function canonicalEvidenceRef(item: CortexEvidenceRefV1): CortexEvidenceRefV1 {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
  const proto = Object.getPrototypeOf(item);
  if (proto !== Object.prototype && proto !== null) return item;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(item)) {
    const value = (item as Record<string, unknown>)[key];
    if (value === undefined) continue;
    Object.defineProperty(out, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as unknown as CortexEvidenceRefV1;
}

function omitUndefinedJson(value: unknown, seen = new Set<object>()): unknown {
  if (Array.isArray(value)) {
    if (seen.has(value)) return value;
    seen.add(value);
    try {
      const out: unknown[] = [];
      for (let i = 0; i < value.length; i += 1) {
        const element = Object.prototype.hasOwnProperty.call(value, i) ? value[i] : undefined;
        out.push(element === undefined ? null : omitUndefinedJson(element, seen));
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    if (seen.has(value)) return value;
    seen.add(value);
    try {
      const record = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(record)) {
        const entry = record[key];
        if (entry === undefined) continue;
        Object.defineProperty(out, key, {
          value: omitUndefinedJson(entry, seen),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }
  return value;
}

export function cortexTraceRoot(input: {
  questionDigest: string;
  image: CortexImageIdentity;
  policy: CortexPolicyV1;
  rounds: readonly CortexRoundV1[];
  selectedIds: readonly string[];
  karEvaluations?: readonly KarResultRefV1[];
  karPlan?: unknown;
  answerRoot: string;
  evidenceRoot: string;
}): string {
  const body: Record<string, unknown> = {
    answerRoot: input.answerRoot,
    evidenceRoot: input.evidenceRoot,
    format: CORTEX_TRACE_FORMAT,
    image: canonicalImageIdentity(input.image),
    karEvaluations: input.karEvaluations ?? [],
    policy: canonicalPolicy(input.policy),
    questionDigest: input.questionDigest,
    rounds: input.rounds,
    selectedIds: [...input.selectedIds],
  };
  if (input.karPlan !== undefined) body.karPlan = omitUndefinedJson(input.karPlan);
  return digest(body);
}

export function sealCortexTrace(
  input: Omit<CortexTraceV1, 'receipt'> & { createdAt?: string },
): CortexTraceV1 {
  const image = canonicalImageIdentity(input.image);
  const policy = canonicalPolicy(input.policy);
  const selectedEvidence = input.selectedEvidence.map(canonicalEvidenceRef);
  const karPlan = input.karPlan === undefined ? undefined : omitUndefinedJson(input.karPlan);
  const answerRoot = cortexAnswerRoot(input.answer);
  const evidenceRoot = cortexEvidenceRoot(selectedEvidence);
  const traceRoot = cortexTraceRoot({
    questionDigest: input.questionDigest,
    image,
    policy,
    rounds: input.rounds,
    selectedIds: selectedEvidence.map((item) => item.id),
    karEvaluations: input.karEvaluations,
    karPlan,
    answerRoot,
    evidenceRoot,
  });
  const receipt: CortexTraceV1['receipt'] = { traceRoot, answerRoot, evidenceRoot };
  if (input.createdAt !== undefined) receipt.createdAt = input.createdAt;
  const trace: CortexTraceV1 = {
    format: CORTEX_TRACE_FORMAT,
    question: input.question,
    questionDigest: input.questionDigest,
    image,
    policy,
    rounds: input.rounds,
    selectedEvidence,
    answer: input.answer,
    receipt,
  };
  if (input.karEvaluations !== undefined) trace.karEvaluations = input.karEvaluations;
  if (karPlan !== undefined) trace.karPlan = karPlan;
  return trace;
}
