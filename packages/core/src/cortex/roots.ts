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

const HAS_OWN = Object.prototype.hasOwnProperty;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  if (ArrayBuffer.isView(value)) return false;
  try { Date.prototype.getTime.call(value); return false; } catch {}
  try { RegExp.prototype.exec.call(value, ''); return false; } catch {}
  try { Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get?.call(value); return false; } catch {}
  try { Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get?.call(value); return false; } catch {}
  return true;
}

function assertDenseArray(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError(`${label} must be an array.`);
  }
  for (let i = 0; i < value.length; i += 1) {
    if (!HAS_OWN.call(value, i)) {
      throw new TypeError(`${label} must not contain sparse holes.`);
    }
  }
  return value;
}

export function cortexQuestionDigest(question: string): string {
  if (typeof question !== 'string') {
    throw new TypeError('Cortex question must be a string.');
  }
  return digest(question);
}

export function cortexEvidenceRoot(evidence: readonly CortexEvidenceRefV1[]): string {
  const items = assertDenseArray(evidence, 'Cortex evidence');
  return digest(
    items.map((raw) => {
      if (!isPlainObject(raw)) {
        throw new TypeError('Cortex evidence entry must be a plain object.');
      }
      const item = raw as unknown as CortexEvidenceRefV1;
      return {
        excerpt: HAS_OWN.call(raw, 'excerpt') ? item.excerpt : undefined,
        id: HAS_OWN.call(raw, 'id') ? item.id : undefined,
        score: HAS_OWN.call(raw, 'score') ? item.score : undefined,
        source: (HAS_OWN.call(raw, 'source') ? item.source : undefined) ?? '',
        sourceDigest: HAS_OWN.call(raw, 'sourceDigest') ? item.sourceDigest : undefined,
      };
    }),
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
  if (!isPlainObject(image)) {
    throw new TypeError('Cortex image identity must be a plain object.');
  }
  const out: CortexImageIdentity = {
    kind: (HAS_OWN.call(image, 'kind') ? image.kind : undefined) as CortexImageIdentity['kind'],
    stateRoot: (HAS_OWN.call(image, 'stateRoot') ? image.stateRoot : undefined) as string,
  };
  if (Object.prototype.hasOwnProperty.call(image, 'commitDigest') && image.commitDigest !== undefined) {
    out.commitDigest = image.commitDigest;
  }
  if (Object.prototype.hasOwnProperty.call(image, 'knowledgeRoot') && image.knowledgeRoot !== undefined) {
    out.knowledgeRoot = image.knowledgeRoot;
  }
  return out;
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
    policy: input.policy,
    questionDigest: input.questionDigest,
    rounds: input.rounds,
    selectedIds: [...input.selectedIds],
  };
  if (input.karPlan !== undefined) body.karPlan = input.karPlan;
  return digest(body);
}

export function sealCortexTrace(
  input: Omit<CortexTraceV1, 'receipt'> & { createdAt?: string },
): CortexTraceV1 {
  const image = canonicalImageIdentity(input.image);
  const answerRoot = cortexAnswerRoot(input.answer);
  const evidenceRoot = cortexEvidenceRoot(input.selectedEvidence);
  const traceRoot = cortexTraceRoot({
    questionDigest: input.questionDigest,
    image,
    policy: input.policy,
    rounds: input.rounds,
    selectedIds: input.selectedEvidence.map((item) => item.id),
    karEvaluations: input.karEvaluations,
    karPlan: input.karPlan,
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
    policy: input.policy,
    rounds: input.rounds,
    selectedEvidence: input.selectedEvidence,
    answer: input.answer,
    receipt,
  };
  if (input.karEvaluations !== undefined) trace.karEvaluations = input.karEvaluations;
  if (input.karPlan !== undefined) trace.karPlan = input.karPlan;
  return trace;
}
