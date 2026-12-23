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

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR !== undefined) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {
      return true;
    }
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, NOOP);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, NOOP);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, NOOP);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  if (BOXED_BIGINT_VALUE_OF !== undefined) {
    try {
      BOXED_BIGINT_VALUE_OF.call(value);
      return true;
    } catch {}
  }
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function assertRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isPlainRecord(value)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be an object.`,
      path
    );
  }
  return value;
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return HAS_OWN.call(record, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function assertDenseArray(value: unknown, path: string): readonly unknown[] {
  let isArr = false;
  let len = 0;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) {
      len = (value as unknown[]).length;
    }
  } catch {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  const arr = value as unknown[];
  const out: unknown[] = new Array(len);
  for (let i = 0; i < len; i += 1) {
    let present = false;
    try {
      present = hasOwn(arr, i);
    } catch {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path} must be an array.`,
        path
      );
    }
    if (!present) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path}[${i}] must not be a sparse array hole.`,
        `${path}[${i}]`
      );
    }
    try {
      out[i] = arr[i];
    } catch {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path}[${i}] could not be read.`,
        `${path}[${i}]`
      );
    }
  }
  return out;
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
