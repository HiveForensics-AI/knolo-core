import { digest } from '../experimental/kar/canonicalize.js';
import { CortexError } from './errors.js';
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

function assertRecord(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be an object.`,
      path
    );
  }
  return value as Record<string, unknown>;
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function assertDenseArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  for (let i = 0; i < value.length; i += 1) {
    if (!hasOwn(value, i)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path}[${i}] must not be a sparse array hole.`,
        `${path}[${i}]`
      );
    }
  }
  return value;
}

function assertString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be a string.`,
      path
    );
  }
  return value;
}

function assertFiniteNumber(value: unknown, path: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Object.is(value, -0)
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be a finite number.`,
      path
    );
  }
  return value;
}

function canonicalImageIdentity(
  value: unknown,
  path: string
): CortexImageIdentity {
  const record = assertRecord(value, path);
  const kind = ownField(record, 'kind');
  if (kind !== 'v4-pack' && kind !== 'v5-image') {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path}.kind must be v4-pack or v5-image.`,
      `${path}.kind`
    );
  }
  const stateRoot = assertString(
    ownField(record, 'stateRoot'),
    `${path}.stateRoot`
  );
  const out: CortexImageIdentity = { kind, stateRoot };
  const commitDigest = ownField(record, 'commitDigest');
  if (commitDigest !== undefined) {
    out.commitDigest = assertString(commitDigest, `${path}.commitDigest`);
  }
  const knowledgeRoot = ownField(record, 'knowledgeRoot');
  if (knowledgeRoot !== undefined) {
    out.knowledgeRoot = assertString(knowledgeRoot, `${path}.knowledgeRoot`);
  }
  return out;
}

export function cortexQuestionDigest(question: string): string {
  if (typeof question !== 'string') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question must be a string.',
      'question'
    );
  }
  return digest(question);
}

export function cortexEvidenceRoot(
  evidence: readonly CortexEvidenceRefV1[]
): string {
  const items = assertDenseArray(evidence, 'selectedEvidence');
  return digest(
    items.map((raw, index) => {
      const path = `selectedEvidence[${index}]`;
      const item = assertRecord(raw, path);
      const source = ownField(item, 'source');
      if (source !== undefined && typeof source !== 'string') {
        throw new CortexError(
          'CORTEX_TRACE_INVALID',
          `${path}.source must be a string.`,
          `${path}.source`
        );
      }
      return {
        excerpt: assertString(ownField(item, 'excerpt'), `${path}.excerpt`),
        id: assertString(ownField(item, 'id'), `${path}.id`),
        score: assertFiniteNumber(ownField(item, 'score'), `${path}.score`),
        source: source ?? '',
        sourceDigest: assertString(
          ownField(item, 'sourceDigest'),
          `${path}.sourceDigest`
        ),
      };
    })
  );
}

export function cortexAnswerRoot(answer: CortexAnswerV1): string {
  const record = assertRecord(answer, 'answer');
  const citations = assertDenseArray(
    ownField(record, 'citations'),
    'answer.citations'
  ).map((raw, index) => {
    const path = `answer.citations[${index}]`;
    const item = assertRecord(raw, path);
    return {
      evidenceId: assertString(
        ownField(item, 'evidenceId'),
        `${path}.evidenceId`
      ),
      excerpt: assertString(ownField(item, 'excerpt'), `${path}.excerpt`),
    };
  });
  const claims = assertDenseArray(
    ownField(record, 'claims'),
    'answer.claims'
  ).map((raw, index) => {
    const path = `answer.claims[${index}]`;
    const item = assertRecord(raw, path);
    const evidenceIds = assertDenseArray(
      ownField(item, 'evidenceIds'),
      `${path}.evidenceIds`
    ).map((id, idIndex) => assertString(id, `${path}.evidenceIds[${idIndex}]`));
    return {
      evidenceIds,
      text: assertString(ownField(item, 'text'), `${path}.text`),
    };
  });
  const gaps = assertDenseArray(ownField(record, 'gaps'), 'answer.gaps').map(
    (raw, index) => {
      const path = `answer.gaps[${index}]`;
      const item = assertRecord(raw, path);
      return {
        reason: assertString(ownField(item, 'reason'), `${path}.reason`),
        subquestion: assertString(
          ownField(item, 'subquestion'),
          `${path}.subquestion`
        ),
      };
    }
  );
  return digest({
    citations,
    claims,
    gaps,
    status: assertString(ownField(record, 'status'), 'answer.status'),
    text: assertString(ownField(record, 'text'), 'answer.text'),
  });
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
  const record = assertRecord(input, 'trace');
  const answerRoot = assertString(
    ownField(record, 'answerRoot'),
    'trace.answerRoot'
  );
  const evidenceRoot = assertString(
    ownField(record, 'evidenceRoot'),
    'trace.evidenceRoot'
  );
  const questionDigest = assertString(
    ownField(record, 'questionDigest'),
    'trace.questionDigest'
  );
  const image = canonicalImageIdentity(
    ownField(record, 'image'),
    'trace.image'
  );
  const policy = assertRecord(ownField(record, 'policy'), 'trace.policy');
  const rounds = assertDenseArray(ownField(record, 'rounds'), 'trace.rounds');
  const selectedIds = assertDenseArray(
    ownField(record, 'selectedIds'),
    'trace.selectedIds'
  ).map((id, index) => assertString(id, `trace.selectedIds[${index}]`));
  const rawKarEvaluations = ownField(record, 'karEvaluations');
  const karEvaluations =
    rawKarEvaluations === undefined
      ? []
      : assertDenseArray(rawKarEvaluations, 'trace.karEvaluations');
  const body: Record<string, unknown> = {
    answerRoot,
    evidenceRoot,
    format: CORTEX_TRACE_FORMAT,
    image,
    karEvaluations,
    policy,
    questionDigest,
    rounds,
    selectedIds,
  };
  const karPlan = ownField(record, 'karPlan');
  if (karPlan !== undefined) body.karPlan = karPlan;
  return digest(body);
}

export function sealCortexTrace(
  input: Omit<CortexTraceV1, 'receipt'> & { createdAt?: string }
): CortexTraceV1 {
  const record = assertRecord(input, 'trace');
  const question = assertString(ownField(record, 'question'), 'trace.question');
  const questionDigest = assertString(
    ownField(record, 'questionDigest'),
    'trace.questionDigest'
  );
  const image = canonicalImageIdentity(
    ownField(record, 'image'),
    'trace.image'
  );
  const policy = assertRecord(
    ownField(record, 'policy'),
    'trace.policy'
  ) as unknown as CortexPolicyV1;
  const rounds = assertDenseArray(
    ownField(record, 'rounds'),
    'trace.rounds'
  ) as readonly CortexRoundV1[];
  const selectedEvidence = assertDenseArray(
    ownField(record, 'selectedEvidence'),
    'trace.selectedEvidence'
  ) as readonly CortexEvidenceRefV1[];
  const answer = ownField(record, 'answer') as CortexAnswerV1;
  const karEvaluations = ownField(record, 'karEvaluations') as
    readonly KarResultRefV1[] | undefined;
  const karPlan = ownField(record, 'karPlan');
  const createdAt = ownField(record, 'createdAt');
  if (createdAt !== undefined && typeof createdAt !== 'string') {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'trace.createdAt must be a string.',
      'trace.createdAt'
    );
  }
  const answerRoot = cortexAnswerRoot(answer);
  const evidenceRoot = cortexEvidenceRoot(selectedEvidence);
  const traceRoot = cortexTraceRoot({
    questionDigest,
    image,
    policy,
    rounds,
    selectedIds: selectedEvidence.map((item) => item.id),
    karEvaluations,
    karPlan,
    answerRoot,
    evidenceRoot,
  });
  const receipt: CortexTraceV1['receipt'] = {
    traceRoot,
    answerRoot,
    evidenceRoot,
  };
  if (createdAt !== undefined) receipt.createdAt = createdAt;
  const trace: CortexTraceV1 = {
    format: CORTEX_TRACE_FORMAT,
    question,
    questionDigest,
    image,
    policy,
    rounds: [...rounds],
    selectedEvidence: [...selectedEvidence],
    answer,
    receipt,
  };
  if (karEvaluations !== undefined) trace.karEvaluations = [...karEvaluations];
  if (karPlan !== undefined) trace.karPlan = karPlan;
  return trace;
}
