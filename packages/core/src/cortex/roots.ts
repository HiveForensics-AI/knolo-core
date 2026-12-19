import { digest } from '../experimental/kar/canonicalize.js';
import type {
  CortexAnswerStatus,
  CortexAnswerV1,
  CortexCitationV1,
  CortexClaimV1,
  CortexEvidenceRefV1,
  CortexGapV1,
  CortexImageIdentity,
  CortexPolicyV1,
  CortexRoundV1,
  CortexTraceV1,
  KarResultRefV1,
} from './types.js';
import { CORTEX_ANSWER_STATUSES, CORTEX_TRACE_FORMAT } from './types.js';

const ANSWER_STATUS_SET = new Set<string>(CORTEX_ANSWER_STATUSES);
const RESERVED_KEYS = new Set<string>([
  '__proto__',
  'constructor',
  'prototype',
]);
const MAX_ARRAY_LEN = 100_000;
const MAX_OBJECT_KEYS = 100_000;
const MAX_JSON_DEPTH = 32;
const MAX_JSON_NODES = 200_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function readOwn(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  try {
    return Object.prototype.hasOwnProperty.call(record, key)
      ? record[key]
      : undefined;
  } catch {
    throw new TypeError(`Failed to read ${label}.`);
  }
}

function readString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`${label} must be a string.`);
  }
  return value;
}

function readFiniteNumber(value: unknown, label: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Object.is(value, -0)
  ) {
    throw new TypeError(`${label} must be a finite number.`);
  }
  return value;
}

function snapshotArray(
  value: unknown,
  label: string,
  maxLen: number
): unknown[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len: unknown;
  try {
    len = (value as readonly unknown[]).length;
  } catch {
    throw new TypeError(`Failed to read ${label} length.`);
  }
  if (typeof len !== 'number' || !Number.isSafeInteger(len) || len < 0) {
    throw new TypeError(`${label} has an invalid length.`);
  }
  if (len > maxLen) {
    throw new RangeError(
      `${label} exceeds maximum allowed length of ${maxLen}.`
    );
  }
  const arr = value as readonly unknown[];
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let item: unknown;
    try {
      if (arr.length !== len) {
        throw new TypeError(`${label} length mutated during snapshot.`);
      }
      if (!Object.prototype.hasOwnProperty.call(arr, i)) {
        throw new TypeError(`${label} must not contain sparse holes.`);
      }
      item = arr[i];
      if (arr.length !== len) {
        throw new TypeError(`${label} length mutated during snapshot.`);
      }
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new TypeError(`Failed to read ${label}[${i}].`);
    }
    out.push(item);
  }
  try {
    if (arr.length !== len) {
      throw new TypeError(`${label} length mutated during snapshot.`);
    }
  } catch (error) {
    if (error instanceof TypeError) throw error;
    throw new TypeError(`Failed to verify ${label} length.`);
  }
  return out;
}

function snapshotStringArray(value: unknown, label: string): string[] {
  const raw = snapshotArray(value, label, MAX_ARRAY_LEN);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    out.push(readString(raw[i], `${label}[${i}]`));
  }
  return out;
}

function snapshotJsonValue(
  value: unknown,
  label: string,
  depth: number,
  budget: { nodes: number },
  ancestors: Set<object>
): unknown {
  budget.nodes += 1;
  if (budget.nodes > MAX_JSON_NODES) {
    throw new RangeError(`${label} exceeds maximum allowed structure size.`);
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    return readFiniteNumber(value, label);
  }
  if (typeof value !== 'object') {
    throw new TypeError(`${label} contains an unsupported value.`);
  }
  if (depth >= MAX_JSON_DEPTH) {
    throw new RangeError(`${label} exceeds maximum allowed nesting depth.`);
  }
  if (ancestors.has(value)) {
    throw new TypeError(`${label} must not contain circular references.`);
  }
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} contains an unreadable object.`);
  }
  ancestors.add(value);
  try {
    if (isArr) {
      const items = snapshotArray(value, label, MAX_ARRAY_LEN);
      const out: unknown[] = [];
      for (let i = 0; i < items.length; i += 1) {
        out.push(
          snapshotJsonValue(
            items[i],
            `${label}[${i}]`,
            depth + 1,
            budget,
            ancestors
          )
        );
      }
      return out;
    }
    if (!isPlainObject(value)) {
      throw new TypeError(`${label} must be a plain object.`);
    }
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      throw new TypeError(`Failed to enumerate ${label} keys.`);
    }
    if (keys.length > MAX_OBJECT_KEYS) {
      throw new RangeError(`${label} exceeds maximum allowed key count.`);
    }
    const out: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (RESERVED_KEYS.has(key)) {
        throw new TypeError(`${label} must not contain reserved key "${key}".`);
      }
      const field = readOwn(value, key, `${label}.${key}`);
      if (field !== undefined) {
        out[key] = snapshotJsonValue(
          field,
          `${label}.${key}`,
          depth + 1,
          budget,
          ancestors
        );
      }
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

function snapshotEvidenceList(
  evidence: unknown,
  label: string
): {
  normalized: Array<{
    excerpt: string;
    id: string;
    score: number;
    source: string;
    sourceDigest: string;
  }>;
  cloned: CortexEvidenceRefV1[];
} {
  const raw = snapshotArray(evidence, label, MAX_ARRAY_LEN);
  const normalized: Array<{
    excerpt: string;
    id: string;
    score: number;
    source: string;
    sourceDigest: string;
  }> = [];
  const cloned: CortexEvidenceRefV1[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isPlainObject(item)) {
      throw new TypeError(`${label}[${i}] must be a plain object.`);
    }
    const excerpt = readString(
      readOwn(item, 'excerpt', `${label}[${i}].excerpt`),
      `${label}[${i}].excerpt`
    );
    const id = readString(
      readOwn(item, 'id', `${label}[${i}].id`),
      `${label}[${i}].id`
    );
    const score = readFiniteNumber(
      readOwn(item, 'score', `${label}[${i}].score`),
      `${label}[${i}].score`
    );
    const sourceRaw = readOwn(item, 'source', `${label}[${i}].source`);
    if (sourceRaw !== undefined && typeof sourceRaw !== 'string') {
      throw new TypeError(
        `${label}[${i}].source must be a string when provided.`
      );
    }
    const sourceDigest = readString(
      readOwn(item, 'sourceDigest', `${label}[${i}].sourceDigest`),
      `${label}[${i}].sourceDigest`
    );
    normalized.push({
      excerpt,
      id,
      score,
      source: sourceRaw ?? '',
      sourceDigest,
    });
    const ref: CortexEvidenceRefV1 = { id, score, excerpt, sourceDigest };
    if (sourceRaw !== undefined) ref.source = sourceRaw;
    cloned.push(ref);
  }
  return { normalized, cloned };
}

function snapshotAnswer(answer: unknown, label: string): CortexAnswerV1 {
  if (!isPlainObject(answer)) {
    throw new TypeError(`${label} must be a plain object.`);
  }
  const status = readOwn(answer, 'status', `${label}.status`);
  if (typeof status !== 'string' || !ANSWER_STATUS_SET.has(status)) {
    throw new TypeError(`${label}.status must be a valid CortexAnswerStatus.`);
  }
  const text = readString(
    readOwn(answer, 'text', `${label}.text`),
    `${label}.text`
  );

  const rawCitations = snapshotArray(
    readOwn(answer, 'citations', `${label}.citations`),
    `${label}.citations`,
    MAX_ARRAY_LEN
  );
  const citations: CortexCitationV1[] = [];
  for (let i = 0; i < rawCitations.length; i += 1) {
    const item = rawCitations[i];
    if (!isPlainObject(item)) {
      throw new TypeError(`${label}.citations[${i}] must be a plain object.`);
    }
    citations.push({
      evidenceId: readString(
        readOwn(item, 'evidenceId', `${label}.citations[${i}].evidenceId`),
        `${label}.citations[${i}].evidenceId`
      ),
      excerpt: readString(
        readOwn(item, 'excerpt', `${label}.citations[${i}].excerpt`),
        `${label}.citations[${i}].excerpt`
      ),
    });
  }

  const rawClaims = snapshotArray(
    readOwn(answer, 'claims', `${label}.claims`),
    `${label}.claims`,
    MAX_ARRAY_LEN
  );
  const claims: CortexClaimV1[] = [];
  for (let i = 0; i < rawClaims.length; i += 1) {
    const item = rawClaims[i];
    if (!isPlainObject(item)) {
      throw new TypeError(`${label}.claims[${i}] must be a plain object.`);
    }
    claims.push({
      evidenceIds: snapshotStringArray(
        readOwn(item, 'evidenceIds', `${label}.claims[${i}].evidenceIds`),
        `${label}.claims[${i}].evidenceIds`
      ),
      text: readString(
        readOwn(item, 'text', `${label}.claims[${i}].text`),
        `${label}.claims[${i}].text`
      ),
    });
  }

  const rawGaps = snapshotArray(
    readOwn(answer, 'gaps', `${label}.gaps`),
    `${label}.gaps`,
    MAX_ARRAY_LEN
  );
  const gaps: CortexGapV1[] = [];
  for (let i = 0; i < rawGaps.length; i += 1) {
    const item = rawGaps[i];
    if (!isPlainObject(item)) {
      throw new TypeError(`${label}.gaps[${i}] must be a plain object.`);
    }
    gaps.push({
      reason: readString(
        readOwn(item, 'reason', `${label}.gaps[${i}].reason`),
        `${label}.gaps[${i}].reason`
      ),
      subquestion: readString(
        readOwn(item, 'subquestion', `${label}.gaps[${i}].subquestion`),
        `${label}.gaps[${i}].subquestion`
      ),
    });
  }

  return {
    citations,
    claims,
    gaps,
    status: status as CortexAnswerStatus,
    text,
  };
}

export function cortexQuestionDigest(question: string): string {
  return digest(readString(question, 'question'));
}

export function cortexEvidenceRoot(
  evidence: readonly CortexEvidenceRefV1[]
): string {
  const { normalized } = snapshotEvidenceList(evidence, 'evidence');
  return digest(normalized);
}

export function cortexAnswerRoot(answer: CortexAnswerV1): string {
  const snap = snapshotAnswer(answer, 'answer');
  return digest({
    citations: snap.citations,
    claims: snap.claims,
    gaps: snap.gaps,
    status: snap.status,
    text: snap.text,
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
  if (!isPlainObject(input)) {
    throw new TypeError('trace root input must be a plain object.');
  }
  const budget = { nodes: 0 };
  const ancestors = new Set<object>();

  const answerRoot = readString(
    readOwn(input, 'answerRoot', 'input.answerRoot'),
    'input.answerRoot'
  );
  const evidenceRoot = readString(
    readOwn(input, 'evidenceRoot', 'input.evidenceRoot'),
    'input.evidenceRoot'
  );
  const questionDigest = readString(
    readOwn(input, 'questionDigest', 'input.questionDigest'),
    'input.questionDigest'
  );
  const selectedIds = snapshotStringArray(
    readOwn(input, 'selectedIds', 'input.selectedIds'),
    'input.selectedIds'
  );
  const rawImage = readOwn(input, 'image', 'input.image');
  if (!isPlainObject(rawImage)) {
    throw new TypeError('input.image must be a plain object.');
  }
  const image = snapshotJsonValue(
    rawImage,
    'input.image',
    0,
    budget,
    ancestors
  );

  const rawPolicy = readOwn(input, 'policy', 'input.policy');
  if (!isPlainObject(rawPolicy)) {
    throw new TypeError('input.policy must be a plain object.');
  }
  const policy = snapshotJsonValue(
    rawPolicy,
    'input.policy',
    0,
    budget,
    ancestors
  );

  const rawRounds = snapshotArray(
    readOwn(input, 'rounds', 'input.rounds'),
    'input.rounds',
    MAX_ARRAY_LEN
  );
  const rounds = snapshotJsonValue(
    rawRounds,
    'input.rounds',
    0,
    budget,
    ancestors
  );

  const rawKarEvaluations = readOwn(
    input,
    'karEvaluations',
    'input.karEvaluations'
  );
  const karEvaluations =
    rawKarEvaluations === undefined
      ? []
      : snapshotJsonValue(
          snapshotArray(
            rawKarEvaluations,
            'input.karEvaluations',
            MAX_ARRAY_LEN
          ),
          'input.karEvaluations',
          0,
          budget,
          ancestors
        );

  const rawKarPlan = readOwn(input, 'karPlan', 'input.karPlan');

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
  if (rawKarPlan !== undefined) {
    body.karPlan = snapshotJsonValue(
      rawKarPlan,
      'input.karPlan',
      0,
      budget,
      ancestors
    );
  }
  return digest(body);
}

export function sealCortexTrace(
  input: Omit<CortexTraceV1, 'receipt'> & { createdAt?: string }
): CortexTraceV1 {
  if (!isPlainObject(input)) {
    throw new TypeError('seal input must be a plain object.');
  }
  const budget = { nodes: 0 };
  const ancestors = new Set<object>();

  const question = readString(
    readOwn(input, 'question', 'input.question'),
    'input.question'
  );
  const questionDigest = readString(
    readOwn(input, 'questionDigest', 'input.questionDigest'),
    'input.questionDigest'
  );
  const createdAtRaw = readOwn(input, 'createdAt', 'input.createdAt');
  if (createdAtRaw !== undefined && typeof createdAtRaw !== 'string') {
    throw new TypeError('input.createdAt must be a string when provided.');
  }

  const rawImage = readOwn(input, 'image', 'input.image');
  if (!isPlainObject(rawImage)) {
    throw new TypeError('input.image must be a plain object.');
  }
  const image = snapshotJsonValue(
    rawImage,
    'input.image',
    0,
    budget,
    ancestors
  ) as CortexImageIdentity;

  const rawPolicy = readOwn(input, 'policy', 'input.policy');
  if (!isPlainObject(rawPolicy)) {
    throw new TypeError('input.policy must be a plain object.');
  }
  const policy = snapshotJsonValue(
    rawPolicy,
    'input.policy',
    0,
    budget,
    ancestors
  ) as CortexPolicyV1;

  const rawRounds = snapshotArray(
    readOwn(input, 'rounds', 'input.rounds'),
    'input.rounds',
    MAX_ARRAY_LEN
  );
  const rounds = snapshotJsonValue(
    rawRounds,
    'input.rounds',
    0,
    budget,
    ancestors
  ) as CortexRoundV1[];

  const { normalized: normalizedEvidence, cloned: selectedEvidence } =
    snapshotEvidenceList(
      readOwn(input, 'selectedEvidence', 'input.selectedEvidence'),
      'input.selectedEvidence'
    );

  const answer = snapshotAnswer(
    readOwn(input, 'answer', 'input.answer'),
    'input.answer'
  );

  const rawKarEvaluations = readOwn(
    input,
    'karEvaluations',
    'input.karEvaluations'
  );
  const karEvaluations =
    rawKarEvaluations === undefined
      ? undefined
      : (snapshotJsonValue(
          snapshotArray(
            rawKarEvaluations,
            'input.karEvaluations',
            MAX_ARRAY_LEN
          ),
          'input.karEvaluations',
          0,
          budget,
          ancestors
        ) as KarResultRefV1[]);

  const rawKarPlan = readOwn(input, 'karPlan', 'input.karPlan');
  const karPlan =
    rawKarPlan === undefined
      ? undefined
      : snapshotJsonValue(rawKarPlan, 'input.karPlan', 0, budget, ancestors);

  const answerRoot = digest({
    citations: answer.citations,
    claims: answer.claims,
    gaps: answer.gaps,
    status: answer.status,
    text: answer.text,
  });
  const evidenceRoot = digest(normalizedEvidence);
  const selectedIds: string[] = [];
  for (let i = 0; i < selectedEvidence.length; i += 1) {
    selectedIds.push(selectedEvidence[i].id);
  }
  const traceBody: Record<string, unknown> = {
    answerRoot,
    evidenceRoot,
    format: CORTEX_TRACE_FORMAT,
    image,
    karEvaluations: karEvaluations ?? [],
    policy,
    questionDigest,
    rounds,
    selectedIds,
  };
  if (karPlan !== undefined) traceBody.karPlan = karPlan;
  const traceRoot = digest(traceBody);

  const receipt: CortexTraceV1['receipt'] = {
    traceRoot,
    answerRoot,
    evidenceRoot,
  };
  if (createdAtRaw !== undefined) receipt.createdAt = createdAtRaw;
  const trace: CortexTraceV1 = {
    format: CORTEX_TRACE_FORMAT,
    question,
    questionDigest,
    image,
    policy,
    rounds,
    selectedEvidence,
    answer,
    receipt,
  };
  if (karEvaluations !== undefined) trace.karEvaluations = karEvaluations;
  if (karPlan !== undefined) trace.karPlan = karPlan;
  return trace;
}
