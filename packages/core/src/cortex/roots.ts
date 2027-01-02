import { digest } from '../experimental/kar/canonicalize.js';
import { hasBuiltInSlot } from '../utils/builtin_slots.js';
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
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const CLEARED_WEB_SLOTS = new WeakSet<object>();

type NodeUtilTypesSubset = {
  isNativeError?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    return proc?.getBuiltinModule?.('node:util/types');
  } catch {
    return undefined;
  }
})();

const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const DOM_EXCEPTION_NAME =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const MAP_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTO(new Map().entries()) as {
      next?: () => unknown;
    } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const SET_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTO(new Set().values()) as {
      next?: () => unknown;
    } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTO((function* () {})()) as {
      return?: () => unknown;
    } | null;
    return typeof proto?.return === 'function' ? proto.return : undefined;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTO([].values()) as { next?: () => unknown } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();
const STRING_ITERATOR_NEXT: (() => unknown) | undefined = (() => {
  try {
    const proto = OBJ_GET_PROTO(''[Symbol.iterator]()) as {
      next?: () => unknown;
    } | null;
    return typeof proto?.next === 'function' ? proto.next : undefined;
  } catch {
    return undefined;
  }
})();

function hasWebBuiltinSlot(value: object): boolean {
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const target = Error as { stackTraceLimit?: unknown };
  const restore = Boolean(limit?.writable);
  if (restore) {
    target.stackTraceLimit = 0;
  }
  try {
    if (URL_HREF) {
      try {
        REFLECT_APPLY(URL_HREF, value, []);
        return true;
      } catch {
        // not a URL
      }
    }
    if (URL_SEARCH_PARAMS_HAS) {
      try {
        REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
        return true;
      } catch {
        // not a URLSearchParams
      }
    }
    if (DOM_EXCEPTION_NAME) {
      try {
        REFLECT_APPLY(DOM_EXCEPTION_NAME, value, []);
        return true;
      } catch {
        // not a DOMException
      }
    }
    if (!NODE_UTIL_TYPES?.isMapIterator && MAP_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(MAP_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not a MapIterator
      }
    }
    if (!NODE_UTIL_TYPES?.isSetIterator && SET_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(SET_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not a SetIterator
      }
    }
    if (!NODE_UTIL_TYPES?.isGeneratorObject && GENERATOR_RETURN) {
      try {
        REFLECT_APPLY(GENERATOR_RETURN, value, []);
        return true;
      } catch {
        // not a Generator
      }
    }
    if (ARRAY_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(ARRAY_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not an ArrayIterator
      }
    }
    if (STRING_ITERATOR_NEXT) {
      try {
        REFLECT_APPLY(STRING_ITERATOR_NEXT, value, []);
        return true;
      } catch {
        // not a StringIterator
      }
    }
  } finally {
    if (restore) {
      target.stackTraceLimit = limit?.value;
    }
  }
  if (!NODE_UTIL_TYPES?.isProxy?.(value)) {
    WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  }
  return false;
}

function hasExoticBuiltInBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (NODE_UTIL_TYPES?.isNativeError?.(value)) return true;
    if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isGeneratorObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isExternal?.(value)) return true;
    if (NODE_UTIL_TYPES?.isMapIterator?.(value)) return true;
    if (NODE_UTIL_TYPES?.isSetIterator?.(value)) return true;
    if (NODE_UTIL_TYPES?.isKeyObject?.(value)) return true;
    if (NODE_UTIL_TYPES?.isCryptoKey?.(value)) return true;
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Symbol.toStringTag in value) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltinSlot(value)) return true;
    return false;
  } catch {
    return true;
  }
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasExoticBuiltInBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isStrictObjectProtoRecord(
  value: unknown
): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (OBJ_GET_PROTO(value) !== Object.prototype) return false;
    return !hasExoticBuiltInBrand(value);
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

function safeHasOwn(record: object, key: PropertyKey): boolean | null {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]);
  } catch {
    return null;
  }
}

function ownField(
  record: Record<string, unknown>,
  key: string,
  path: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch (error) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path}.${key} could not be read.`,
      `${path}.${key}`,
      error
    );
  }
}

function safeArrayLength(value: unknown[]): number | null {
  try {
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    return len;
  } catch {
    return null;
  }
}

function assertDenseArray(value: unknown, path: string): readonly unknown[] {
  let isArr = false;
  let len: unknown = 0;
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
    !Number.isSafeInteger(len) ||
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
  if (len > 0) {
    const first = safeHasOwn(arr, 0);
    if (first === null) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path} must be an array.`,
        path
      );
    }
    if (!first) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path}[0] must not be a sparse array hole.`,
        `${path}[0]`
      );
    }
    const last = safeHasOwn(arr, len - 1);
    if (last === null) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path} must be an array.`,
        path
      );
    }
    if (!last) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path}[${len - 1}] must not be a sparse array hole.`,
        `${path}[${len - 1}]`
      );
    }
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: unknown;
    try {
      curLen = arr.length;
    } catch {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path} must be an array.`,
        path
      );
    }
    if (!Object.is(curLen, len)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path} length changed during validation.`,
        path
      );
    }
    const present = safeHasOwn(arr, i);
    if (present === null) {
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
    let item: unknown;
    try {
      item = arr[i];
      curLen = arr.length;
    } catch {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path}[${i}] could not be read.`,
        `${path}[${i}]`
      );
    }
    if (!Object.is(curLen, len)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `${path} length changed during validation.`,
        path
      );
    }
    out.push(item);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  if (!Object.is(endLen, len)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} length changed during validation.`,
      path
    );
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
  const kind = ownField(record, 'kind', path);
  if (kind !== 'v4-pack' && kind !== 'v5-image') {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path}.kind must be v4-pack or v5-image.`,
      `${path}.kind`
    );
  }
  const stateRoot = assertString(
    ownField(record, 'stateRoot', path),
    `${path}.stateRoot`
  );
  const out: CortexImageIdentity = { kind, stateRoot };
  const commitDigest = ownField(record, 'commitDigest', path);
  if (commitDigest !== undefined) {
    out.commitDigest = assertString(commitDigest, `${path}.commitDigest`);
  }
  const knowledgeRoot = ownField(record, 'knowledgeRoot', path);
  if (knowledgeRoot !== undefined) {
    out.knowledgeRoot = assertString(knowledgeRoot, `${path}.knowledgeRoot`);
  }
  return out;
}

function canonicalPolicy(value: unknown, path: string): CortexPolicyV1 {
  const record = assertRecord(value, path);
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
    const val = ownField(record, key, path);
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out as unknown as CortexPolicyV1;
}

function canonicalEvidenceRef(raw: unknown, path: string): CortexEvidenceRefV1 {
  const item = assertRecord(raw, path);
  let keys: string[];
  try {
    keys = Object.keys(item);
  } catch (error) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path} could not be enumerated.`,
      path,
      error
    );
  }
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const val = ownField(item, key, path);
    if (val === undefined) continue;
    Object.defineProperty(out, key, {
      value: val,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  // Validate required fields on the single-read snapshot.
  assertString(ownField(out, 'excerpt', path), `${path}.excerpt`);
  assertString(ownField(out, 'id', path), `${path}.id`);
  assertFiniteNumber(ownField(out, 'score', path), `${path}.score`);
  const source = ownField(out, 'source', path);
  if (source !== undefined && typeof source !== 'string') {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `${path}.source must be a string.`,
      `${path}.source`
    );
  }
  assertString(ownField(out, 'sourceDigest', path), `${path}.sourceDigest`);
  return out as unknown as CortexEvidenceRefV1;
}

function omitUndefinedJson(value: unknown, seen = new Set<object>()): unknown {
  if (!value || typeof value !== 'object') return value;
  try {
    if (safeIsArray(value)) {
      if (seen.has(value)) return value;
      const len = safeArrayLength(value);
      if (len === null) return value;
      if (
        len > 0 &&
        (safeHasOwn(value, 0) !== true || safeHasOwn(value, len - 1) !== true)
      ) {
        return value;
      }
      seen.add(value);
      try {
        const out: unknown[] = [];
        for (let i = 0; i < len; i += 1) {
          if (!Object.is(value.length, len)) return value;
          if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
            return value;
          }
          const element = value[i];
          if (!Object.is(value.length, len)) return value;
          out.push(
            element === undefined ? null : omitUndefinedJson(element, seen)
          );
        }
        if (!Object.is(value.length, len)) return value;
        return out;
      } finally {
        seen.delete(value);
      }
    }
    if (!isStrictObjectProtoRecord(value)) return value;
    if (seen.has(value)) return value;
    seen.add(value);
    try {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
        const entry = value[key];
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
  } catch {
    return value;
  }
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
      const source = ownField(item, 'source', path);
      if (source !== undefined && typeof source !== 'string') {
        throw new CortexError(
          'CORTEX_TRACE_INVALID',
          `${path}.source must be a string.`,
          `${path}.source`
        );
      }
      return {
        excerpt: assertString(
          ownField(item, 'excerpt', path),
          `${path}.excerpt`
        ),
        id: assertString(ownField(item, 'id', path), `${path}.id`),
        score: assertFiniteNumber(
          ownField(item, 'score', path),
          `${path}.score`
        ),
        source: source ?? '',
        sourceDigest: assertString(
          ownField(item, 'sourceDigest', path),
          `${path}.sourceDigest`
        ),
      };
    })
  );
}

export function cortexAnswerRoot(answer: CortexAnswerV1): string {
  const record = assertRecord(answer, 'answer');
  const citations = assertDenseArray(
    ownField(record, 'citations', 'answer'),
    'answer.citations'
  ).map((raw, index) => {
    const path = `answer.citations[${index}]`;
    const item = assertRecord(raw, path);
    return {
      evidenceId: assertString(
        ownField(item, 'evidenceId', path),
        `${path}.evidenceId`
      ),
      excerpt: assertString(ownField(item, 'excerpt', path), `${path}.excerpt`),
    };
  });
  const claims = assertDenseArray(
    ownField(record, 'claims', 'answer'),
    'answer.claims'
  ).map((raw, index) => {
    const path = `answer.claims[${index}]`;
    const item = assertRecord(raw, path);
    const evidenceIds = assertDenseArray(
      ownField(item, 'evidenceIds', path),
      `${path}.evidenceIds`
    ).map((id, idIndex) => assertString(id, `${path}.evidenceIds[${idIndex}]`));
    return {
      evidenceIds,
      text: assertString(ownField(item, 'text', path), `${path}.text`),
    };
  });
  const gaps = assertDenseArray(
    ownField(record, 'gaps', 'answer'),
    'answer.gaps'
  ).map((raw, index) => {
    const path = `answer.gaps[${index}]`;
    const item = assertRecord(raw, path);
    return {
      reason: assertString(ownField(item, 'reason', path), `${path}.reason`),
      subquestion: assertString(
        ownField(item, 'subquestion', path),
        `${path}.subquestion`
      ),
    };
  });
  return digest({
    citations,
    claims,
    gaps,
    status: assertString(ownField(record, 'status', 'answer'), 'answer.status'),
    text: assertString(ownField(record, 'text', 'answer'), 'answer.text'),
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
    ownField(record, 'answerRoot', 'trace'),
    'trace.answerRoot'
  );
  const evidenceRoot = assertString(
    ownField(record, 'evidenceRoot', 'trace'),
    'trace.evidenceRoot'
  );
  const questionDigest = assertString(
    ownField(record, 'questionDigest', 'trace'),
    'trace.questionDigest'
  );
  const image = canonicalImageIdentity(
    ownField(record, 'image', 'trace'),
    'trace.image'
  );
  const policy = canonicalPolicy(
    ownField(record, 'policy', 'trace'),
    'trace.policy'
  );
  const rounds = assertDenseArray(
    ownField(record, 'rounds', 'trace'),
    'trace.rounds'
  );
  const selectedIds = assertDenseArray(
    ownField(record, 'selectedIds', 'trace'),
    'trace.selectedIds'
  ).map((id, index) => assertString(id, `trace.selectedIds[${index}]`));
  const rawKarEvaluations = ownField(record, 'karEvaluations', 'trace');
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
  const karPlan = ownField(record, 'karPlan', 'trace');
  if (karPlan !== undefined) body.karPlan = omitUndefinedJson(karPlan);
  return digest(body);
}

export function sealCortexTrace(
  input: Omit<CortexTraceV1, 'receipt'> & { createdAt?: string }
): CortexTraceV1 {
  const record = assertRecord(input, 'trace');
  const question = assertString(
    ownField(record, 'question', 'trace'),
    'trace.question'
  );
  const questionDigest = assertString(
    ownField(record, 'questionDigest', 'trace'),
    'trace.questionDigest'
  );
  const image = canonicalImageIdentity(
    ownField(record, 'image', 'trace'),
    'trace.image'
  );
  const policy = canonicalPolicy(
    ownField(record, 'policy', 'trace'),
    'trace.policy'
  );
  const rounds = assertDenseArray(
    ownField(record, 'rounds', 'trace'),
    'trace.rounds'
  ) as readonly CortexRoundV1[];
  const rawSelectedEvidence = assertDenseArray(
    ownField(record, 'selectedEvidence', 'trace'),
    'trace.selectedEvidence'
  );
  const selectedEvidence = rawSelectedEvidence.map((item, index) =>
    canonicalEvidenceRef(item, `selectedEvidence[${index}]`)
  );
  const answer = ownField(record, 'answer', 'trace') as CortexAnswerV1;
  const rawKarEvaluations = ownField(record, 'karEvaluations', 'trace');
  const karEvaluations =
    rawKarEvaluations === undefined
      ? undefined
      : (assertDenseArray(
          rawKarEvaluations,
          'trace.karEvaluations'
        ) as readonly KarResultRefV1[]);
  const rawKarPlan = ownField(record, 'karPlan', 'trace');
  const karPlan =
    rawKarPlan === undefined ? undefined : omitUndefinedJson(rawKarPlan);
  const createdAt = ownField(record, 'createdAt', 'trace');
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
    selectedEvidence,
    answer,
    receipt,
  };
  if (karEvaluations !== undefined) trace.karEvaluations = [...karEvaluations];
  if (karPlan !== undefined) trace.karPlan = karPlan;
  return trace;
}
