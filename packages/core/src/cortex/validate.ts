import { CortexError, type CortexCode } from './errors.js';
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
  type CortexAnswerStatus,
  type CortexAnswerV1,
  type CortexCitationV1,
  type CortexClaimV1,
  type CortexEvidenceRefV1,
  type CortexGapV1,
  type CortexImageIdentity,
  type CortexPolicyV1,
  type CortexQueryReceiptV1,
  type CortexRejectedRefV1,
  type CortexRoundV1,
  type CortexTraceV1,
  type KarResultRefV1,
} from './types.js';

const MAX_ANSWER_ITEMS = 65_536;
const MAX_KAR_EVALUATIONS = 256;
const MAX_KAR_PLAN_DEPTH = 64;
const MAX_KAR_PLAN_NODES = 10_000;

const ALLOWED_ANSWER_STATUSES = new Set<string>(CORTEX_ANSWER_STATUSES);

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const FN_TO_STRING = Function.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;

type NodeUtilTypes = {
  isNativeError(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isMapIterator(value: unknown): boolean;
  isSetIterator(value: unknown): boolean;
  isAnyArrayBuffer(value: unknown): boolean;
  isArrayBufferView(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isExternal(value: unknown): boolean;
  isProxy?(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      return mod?.types;
    }
  } catch {
    /* ignore non-Node runtimes */
  }
  return undefined;
})();

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTO(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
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
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const MAP_ITER_NEXT = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const SET_ITER_NEXT = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = (): void => {};

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [DATE_VALUE_OF, []],
  [REGEXP_SOURCE_GET, []],
  [MAP_SIZE_GET, []],
  [SET_SIZE_GET, []],
  [ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [DATA_VIEW_BYTE_LENGTH_GET, []],
  [WEAK_MAP_HAS, [SENTINEL_OBJ]],
  [WEAK_SET_HAS, [SENTINEL_OBJ]],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [BOXED_BOOLEAN_VALUE_OF, []],
  [BOXED_NUMBER_VALUE_OF, []],
  [BOXED_STRING_VALUE_OF, []],
  [BOXED_BIGINT_VALUE_OF, []],
  [BOXED_SYMBOL_VALUE_OF, []],
];

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

// Cache only immutable internal-slot clearance for non-Proxy plain objects.
// Prototype, Symbol.toStringTag, and Object.prototype.toString remain uncached.
const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function runWithZeroStackTrace<T>(fn: () => T): T {
  let saved: unknown;
  let changed = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (
      desc &&
      REFLECT_APPLY(HAS_OWN, desc, ['value']) &&
      REFLECT_APPLY(HAS_OWN, desc, ['writable']) &&
      desc.writable === true
    ) {
      saved = desc.value;
      if (saved !== 0) {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
        changed = true;
      }
    }
  } catch {
    /* Error or stackTraceLimit is non-writable/frozen; proceed normally */
  }
  try {
    return fn();
  } finally {
    if (changed) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = saved;
      } catch {
        /* ignore if frozen mid-call */
      }
    }
  }
}

function hasExtraExoticSlots(value: object): boolean {
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function hasFallbackExoticSlots(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG_GET, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not a Promise */
  }
  for (const [probe, args] of FALLBACK_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function hasExoticBrand(value: object): boolean {
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }

  let isProxy = false;
  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isPromise(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isMapIterator(value) ||
        NODE_UTIL_TYPES.isSetIterator(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isArrayBufferView(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isExternal(value)
      ) {
        return true;
      }
      if (typeof NODE_UTIL_TYPES.isProxy === 'function') {
        isProxy = NODE_UTIL_TYPES.isProxy(value);
      }
    } catch {
      return true;
    }
  }

  if (!isProxy && SLOT_CLEARED_OBJECTS.has(value)) {
    return false;
  }

  const exotic = runWithZeroStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined && hasFallbackExoticSlots(value)) {
      return true;
    }
    return hasExtraExoticSlots(value);
  });
  if (exotic) return true;

  if (!isProxy) {
    SLOT_CLEARED_OBJECTS.add(value);
  }
  return false;
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (OBJ_GET_PROTO(proto) !== null) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (
      !ctorDesc ||
      !REFLECT_APPLY(HAS_OWN, ctorDesc, ['value']) ||
      typeof ctorDesc.value !== 'function'
    ) {
      return false;
    }
    const ctor = ctorDesc.value;
    if (ctor === Object) return false;
    const ctorProtoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (
      !ctorProtoDesc ||
      !REFLECT_APPLY(HAS_OWN, ctorProtoDesc, ['value']) ||
      ctorProtoDesc.value !== proto ||
      ctorProtoDesc.writable !== false ||
      ctorProtoDesc.configurable !== false
    ) {
      return false;
    }
    if (
      REFLECT_APPLY(FN_TO_STRING, ctor, []) !==
      'function Object() { [native code] }'
    ) {
      return false;
    }
    const fnProto = OBJ_GET_PROTO(ctor);
    if (typeof fnProto !== 'function' || OBJ_GET_PROTO(fnProto) !== proto) {
      return false;
    }
    const toStringDesc = Object.getOwnPropertyDescriptor(proto, 'toString');
    const hasOwnDesc = Object.getOwnPropertyDescriptor(proto, 'hasOwnProperty');
    return (
      Boolean(
        toStringDesc &&
        REFLECT_APPLY(HAS_OWN, toStringDesc, ['value']) &&
        typeof toStringDesc.value === 'function' &&
        toStringDesc.enumerable === false &&
        REFLECT_APPLY(FN_TO_STRING, toStringDesc.value, []) ===
          'function toString() { [native code] }'
      ) &&
      Boolean(
        hasOwnDesc &&
        REFLECT_APPLY(HAS_OWN, hasOwnDesc, ['value']) &&
        typeof hasOwnDesc.value === 'function' &&
        hasOwnDesc.enumerable === false &&
        REFLECT_APPLY(FN_TO_STRING, hasOwnDesc.value, []) ===
          'function hasOwnProperty() { [native code] }'
      )
    );
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (
    proto !== Object.prototype &&
    proto !== null &&
    !(typeof proto === 'object' && isCrossRealmObjectPrototype(proto))
  ) {
    return false;
  }
  return !hasExoticBrand(value);
}

function readOwn(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  code: CortexCode = 'CORTEX_TRACE_INVALID'
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]) ? obj[key] : undefined;
  } catch {
    throw new CortexError(code, `Failed to read ${path}.`, path);
  }
}

function defineOwn(target: object, key: PropertyKey, value: unknown): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function appendOwn<T>(target: T[], value: T): void {
  defineOwn(target, target.length, value);
}

function snapshotDenseArray(
  value: unknown,
  maxLen: number,
  path: string,
  nonArrayCode: CortexCode = 'CORTEX_TRACE_INVALID',
  nonArrayMessage = `Expected an array at ${path}.`
): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new CortexError(nonArrayCode, nonArrayMessage, path);
  }
  const arr = value as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `Failed to read ${path} length.`,
      path
    );
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0
  ) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `Array length at ${path} is invalid.`,
      path
    );
  }
  if (len > maxLen) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `Array at ${path} exceeds the maximum cap.`,
      path
    );
  }
  const out: unknown[] = [];
  for (let index = 0; index < len; index += 1) {
    let hasItem = false;
    let item: unknown;
    try {
      hasItem = REFLECT_APPLY(HAS_OWN, arr, [index]);
      item = hasItem ? arr[index] : undefined;
    } catch {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        `Failed to read ${path}[${index}].`,
        path
      );
    }
    if (!hasItem) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Trace arrays must not be sparse.',
        path
      );
    }
    appendOwn(out, item);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `Failed to verify ${path} length.`,
      path
    );
  }
  if (!Object.is(endLen, len)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      `Array at ${path} mutated during validation.`,
      path
    );
  }
  return out;
}

function snapshotKarPlan(value: unknown, path: string): unknown {
  const budget = { remaining: MAX_KAR_PLAN_NODES };
  const active = new Set<object>();
  return snapshotJsonNode(value, 0, budget, active, path);
}

function snapshotJsonNode(
  value: unknown,
  depth: number,
  budget: { remaining: number },
  active: Set<object>,
  path: string
): unknown {
  if (depth > MAX_KAR_PLAN_DEPTH) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'karPlan exceeds maximum nesting depth.',
      path
    );
  }
  budget.remaining -= 1;
  if (budget.remaining < 0) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'karPlan exceeds maximum node count.',
      path
    );
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'karPlan numbers must be finite and not -0.',
        path
      );
    }
    return value;
  }
  if (!value || typeof value !== 'object') {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'karPlan contains an unsupported value.',
      path
    );
  }
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'karPlan contains an unreadable value.',
      path
    );
  }
  if (active.has(value)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'karPlan must not contain cycles.',
      path
    );
  }
  if (isArr) {
    const items = snapshotDenseArray(value, budget.remaining, path);
    active.add(value);
    try {
      const out: unknown[] = [];
      for (let i = 0; i < items.length; i += 1) {
        appendOwn(
          out,
          snapshotJsonNode(items[i], depth + 1, budget, active, path)
        );
      }
      return out;
    } finally {
      active.delete(value);
    }
  }
  if (!isPlainRecord(value)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'karPlan objects must be plain records.',
      path
    );
  }
  let keys: string[];
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'karPlan must not contain symbol keys.',
        path
      );
    }
    keys = Object.keys(value);
  } catch (err) {
    if (err instanceof CortexError) throw err;
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Failed to read karPlan keys.',
      path
    );
  }
  if (keys.length > budget.remaining) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'karPlan exceeds maximum node count.',
      path
    );
  }
  active.add(value);
  try {
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      const child = readOwn(value, key, path);
      if (child === undefined) continue;
      defineOwn(
        out,
        key,
        snapshotJsonNode(child, depth + 1, budget, active, path)
      );
    }
    return out;
  } finally {
    active.delete(value);
  }
}

export function validateCortexTrace(input: unknown): CortexTraceV1 {
  if (!isPlainRecord(input)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Cortex trace must be an object.',
      'trace'
    );
  }
  const format = readOwn(input, 'format', 'format');
  if (format !== CORTEX_TRACE_FORMAT) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Unsupported cortex trace format.',
      'format'
    );
  }
  const question = readOwn(input, 'question', 'question');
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
  const questionDigest = readOwn(input, 'questionDigest', 'questionDigest');
  if (
    typeof questionDigest !== 'string' ||
    questionDigest !== cortexQuestionDigest(question)
  ) {
    throw new CortexError(
      'CORTEX_ROOT_MISMATCH',
      'questionDigest does not match the question.',
      'questionDigest'
    );
  }
  const image = readImage(readOwn(input, 'image', 'image'));
  const policy = readPolicy(readOwn(input, 'policy', 'policy'));
  const rounds = readRounds(readOwn(input, 'rounds', 'rounds'), policy);
  const selected = readEvidence(
    readOwn(input, 'selectedEvidence', 'selectedEvidence'),
    policy
  );
  const selectedByRound = new Set<string>();
  for (const round of rounds) {
    for (const id of round.selectedIds) {
      selectedByRound.add(id);
    }
  }
  const selectedIds: string[] = [];
  for (const item of selected) {
    if (!selectedByRound.has(item.id)) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        `Evidence ${item.id} was not selected by a round.`,
        'selectedEvidence'
      );
    }
    appendOwn(selectedIds, item.id);
  }
  const answer = readAnswer(
    readOwn(input, 'answer', 'answer'),
    selected,
    policy
  );
  const rawKarEvaluations = readOwn(input, 'karEvaluations', 'karEvaluations');
  const karEvaluations =
    rawKarEvaluations === undefined
      ? undefined
      : readKarRefs(rawKarEvaluations);
  const rawKarPlan = readOwn(input, 'karPlan', 'karPlan');
  const karPlan =
    rawKarPlan === undefined
      ? undefined
      : snapshotKarPlan(rawKarPlan, 'karPlan');
  const rawReceipt = readOwn(input, 'receipt', 'receipt');
  if (!isPlainRecord(rawReceipt)) {
    throw new CortexError(
      'CORTEX_ROOT_MISMATCH',
      'Trace roots do not match the trace body.',
      'receipt'
    );
  }
  const createdAt = readOwn(rawReceipt, 'createdAt', 'receipt.createdAt');
  if (createdAt !== undefined && !isCreatedAt(createdAt)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'createdAt must be a short string.',
      'receipt.createdAt'
    );
  }
  const claimedAnswerRoot = readOwn(
    rawReceipt,
    'answerRoot',
    'receipt.answerRoot',
    'CORTEX_ROOT_MISMATCH'
  );
  const claimedEvidenceRoot = readOwn(
    rawReceipt,
    'evidenceRoot',
    'receipt.evidenceRoot',
    'CORTEX_ROOT_MISMATCH'
  );
  const claimedTraceRoot = readOwn(
    rawReceipt,
    'traceRoot',
    'receipt.traceRoot',
    'CORTEX_ROOT_MISMATCH'
  );

  const answerRoot = cortexAnswerRoot(answer);
  const evidenceRoot = cortexEvidenceRoot(selected);
  const traceRoot = cortexTraceRoot({
    questionDigest,
    image,
    policy,
    rounds,
    selectedIds,
    karEvaluations,
    karPlan,
    answerRoot,
    evidenceRoot,
  });
  if (
    claimedAnswerRoot !== answerRoot ||
    claimedEvidenceRoot !== evidenceRoot ||
    claimedTraceRoot !== traceRoot
  ) {
    throw new CortexError(
      'CORTEX_ROOT_MISMATCH',
      'Trace roots do not match the trace body.',
      'receipt'
    );
  }
  const receiptSnapshot: CortexTraceV1['receipt'] = {
    traceRoot: claimedTraceRoot,
    answerRoot: claimedAnswerRoot,
    evidenceRoot: claimedEvidenceRoot,
  };
  if (createdAt !== undefined) {
    defineOwn(receiptSnapshot, 'createdAt', createdAt);
  }
  const traceSnapshot: CortexTraceV1 = {
    format: CORTEX_TRACE_FORMAT,
    question,
    questionDigest,
    image,
    policy,
    rounds,
    selectedEvidence: selected,
    answer,
    receipt: receiptSnapshot,
  };
  if (karEvaluations !== undefined) {
    defineOwn(traceSnapshot, 'karEvaluations', karEvaluations);
  }
  if (karPlan !== undefined) {
    defineOwn(traceSnapshot, 'karPlan', karPlan);
  }
  return traceSnapshot;
}

function readImage(raw: unknown): CortexImageIdentity {
  if (!isPlainRecord(raw)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace image identity is invalid.',
      'image'
    );
  }
  const kind = readOwn(raw, 'kind', 'image.kind');
  const stateRoot = readOwn(raw, 'stateRoot', 'image.stateRoot');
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
  const commitDigest = readOwn(raw, 'commitDigest', 'image.commitDigest');
  if (commitDigest !== undefined) {
    if (typeof commitDigest !== 'string') {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'commitDigest is invalid.',
        'image.commitDigest'
      );
    }
    defineOwn(out, 'commitDigest', commitDigest);
  }
  const knowledgeRoot = readOwn(raw, 'knowledgeRoot', 'image.knowledgeRoot');
  if (knowledgeRoot !== undefined) {
    if (typeof knowledgeRoot !== 'string') {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'knowledgeRoot is invalid.',
        'image.knowledgeRoot'
      );
    }
    defineOwn(out, 'knowledgeRoot', knowledgeRoot);
  }
  return out;
}

function readPolicy(raw: unknown): CortexPolicyV1 {
  if (!isPlainRecord(raw)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace policy is missing.',
      'policy'
    );
  }
  const maxRounds = readOwn(raw, 'maxRounds', 'policy.maxRounds');
  if (maxRounds === undefined) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Policy field maxRounds is missing.',
      'policy.maxRounds'
    );
  }
  const maxCandidatesPerRound = readOwn(
    raw,
    'maxCandidatesPerRound',
    'policy.maxCandidatesPerRound'
  );
  if (maxCandidatesPerRound === undefined) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Policy field maxCandidatesPerRound is missing.',
      'policy.maxCandidatesPerRound'
    );
  }
  const maxEvidenceInAnswer = readOwn(
    raw,
    'maxEvidenceInAnswer',
    'policy.maxEvidenceInAnswer'
  );
  if (maxEvidenceInAnswer === undefined) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Policy field maxEvidenceInAnswer is missing.',
      'policy.maxEvidenceInAnswer'
    );
  }
  const requireCitations = readOwn(
    raw,
    'requireCitations',
    'policy.requireCitations'
  );
  if (requireCitations === undefined) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Policy field requireCitations is missing.',
      'policy.requireCitations'
    );
  }
  const allowSemanticRerank = readOwn(
    raw,
    'allowSemanticRerank',
    'policy.allowSemanticRerank'
  );
  if (allowSemanticRerank === undefined) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Policy field allowSemanticRerank is missing.',
      'policy.allowSemanticRerank'
    );
  }
  const allowAbstain = readOwn(raw, 'allowAbstain', 'policy.allowAbstain');
  if (allowAbstain === undefined) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Policy field allowAbstain is missing.',
      'policy.allowAbstain'
    );
  }

  if (
    typeof maxRounds !== 'number' ||
    !Number.isSafeInteger(maxRounds) ||
    Object.is(maxRounds, -0) ||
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
    !Number.isSafeInteger(maxCandidatesPerRound) ||
    Object.is(maxCandidatesPerRound, -0) ||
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
    !Number.isSafeInteger(maxEvidenceInAnswer) ||
    Object.is(maxEvidenceInAnswer, -0) ||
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
  rawRounds: unknown,
  policy: CortexPolicyV1
): CortexRoundV1[] {
  const items = snapshotDenseArray(
    rawRounds,
    policy.maxRounds,
    'rounds',
    'CORTEX_TRACE_INVALID',
    'Trace rounds are missing or over the policy cap.'
  );
  if (items.length < 1) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Trace rounds are missing or over the policy cap.',
      'rounds'
    );
  }
  const roundsOut: CortexRoundV1[] = [];
  for (let index = 0; index < items.length; index += 1) {
    const rawRound = items[index];
    const basePath = `rounds.${index}`;
    if (!isPlainRecord(rawRound)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Round must be an object.',
        basePath
      );
    }
    const roundNumber = readOwn(rawRound, 'round', `${basePath}.round`);
    if (
      typeof roundNumber !== 'number' ||
      Object.is(roundNumber, -0) ||
      roundNumber !== index + 1
    ) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Round numbers must start at 1.',
        `${basePath}.round`
      );
    }
    const query = readOwn(rawRound, 'query', `${basePath}.query`);
    const normalizedQuery = readOwn(
      rawRound,
      'normalizedQuery',
      `${basePath}.normalizedQuery`
    );
    const reason = readOwn(rawRound, 'reason', `${basePath}.reason`);
    if (
      typeof query !== 'string' ||
      typeof normalizedQuery !== 'string' ||
      typeof reason !== 'string'
    ) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Round query fields are invalid.',
        basePath
      );
    }
    const rawLexical = snapshotDenseArray(
      readOwn(rawRound, 'lexicalHitIds', `${basePath}.lexicalHitIds`),
      policy.maxCandidatesPerRound,
      `${basePath}.lexicalHitIds`,
      'CORTEX_TRACE_INVALID',
      'Round hits exceed the candidate cap.'
    );
    const lexicalHitIds: string[] = [];
    const hits = new Set<string>();
    for (const hitId of rawLexical) {
      if (typeof hitId !== 'string') {
        throw new CortexError(
          'CORTEX_TRACE_INVALID',
          'Round hit ids must be strings.',
          `${basePath}.lexicalHitIds`
        );
      }
      if (hits.has(hitId)) {
        throw new CortexError(
          'CORTEX_TRACE_INVALID',
          'Round hits must be unique.',
          `${basePath}.lexicalHitIds`
        );
      }
      hits.add(hitId);
      appendOwn(lexicalHitIds, hitId);
    }
    const rawSelected = snapshotDenseArray(
      readOwn(rawRound, 'selectedIds', `${basePath}.selectedIds`),
      policy.maxCandidatesPerRound,
      `${basePath}.selectedIds`,
      'CORTEX_EVIDENCE_UNBOUND',
      'A selected id is not in that round.'
    );
    const selectedIds: string[] = [];
    for (const id of rawSelected) {
      if (typeof id !== 'string' || !hits.has(id)) {
        throw new CortexError(
          'CORTEX_EVIDENCE_UNBOUND',
          'A selected id is not in that round.',
          `${basePath}.selectedIds`
        );
      }
      appendOwn(selectedIds, id);
    }
    const rawRejected = snapshotDenseArray(
      readOwn(rawRound, 'rejected', `${basePath}.rejected`),
      policy.maxCandidatesPerRound,
      `${basePath}.rejected`,
      'CORTEX_TRACE_INVALID',
      'Rejected evidence is invalid.'
    );
    const rejected: CortexRejectedRefV1[] = [];
    for (const rawItem of rawRejected) {
      if (!isPlainRecord(rawItem)) {
        throw new CortexError(
          'CORTEX_TRACE_INVALID',
          'Rejected evidence is invalid.',
          `${basePath}.rejected`
        );
      }
      const itemId = readOwn(rawItem, 'id', `${basePath}.rejected`);
      const itemReason = readOwn(rawItem, 'reason', `${basePath}.rejected`);
      if (
        typeof itemId !== 'string' ||
        !hits.has(itemId) ||
        typeof itemReason !== 'string'
      ) {
        throw new CortexError(
          'CORTEX_TRACE_INVALID',
          'Rejected evidence is invalid.',
          `${basePath}.rejected`
        );
      }
      appendOwn(rejected, { id: itemId, reason: itemReason });
    }
    const queryReceipt = readReceipt(
      readOwn(
        rawRound,
        'queryReceipt',
        'queryReceipt',
        'CORTEX_RECEIPT_MISMATCH'
      ),
      normalizedQuery
    );
    appendOwn(roundsOut, {
      round: roundNumber,
      query,
      normalizedQuery,
      lexicalHitIds,
      selectedIds,
      rejected,
      reason,
      queryReceipt,
    });
  }
  return roundsOut;
}

function readReceipt(
  raw: unknown,
  normalizedQuery: string
): CortexQueryReceiptV1 {
  if (!isPlainRecord(raw)) {
    throw new CortexError(
      'CORTEX_RECEIPT_MISMATCH',
      'Round receipt does not match the normalized query.',
      'queryReceipt'
    );
  }
  const receiptQuery = readOwn(
    raw,
    'normalizedQuery',
    'queryReceipt',
    'CORTEX_RECEIPT_MISMATCH'
  );
  if (receiptQuery !== normalizedQuery) {
    throw new CortexError(
      'CORTEX_RECEIPT_MISMATCH',
      'Round receipt does not match the normalized query.',
      'queryReceipt'
    );
  }
  const kind = readOwn(raw, 'kind', 'queryReceipt', 'CORTEX_RECEIPT_MISMATCH');
  if (kind === 'v4-receipt') {
    const replayHash = readOwn(
      raw,
      'replayHash',
      'queryReceipt',
      'CORTEX_RECEIPT_MISMATCH'
    );
    const packDigest = readOwn(
      raw,
      'packDigest',
      'queryReceipt',
      'CORTEX_RECEIPT_MISMATCH'
    );
    if (typeof replayHash !== 'string' || typeof packDigest !== 'string') {
      throw new CortexError(
        'CORTEX_RECEIPT_MISMATCH',
        'V4 retrieval receipt is incomplete.',
        'queryReceipt'
      );
    }
    return { kind: 'v4-receipt', replayHash, packDigest, normalizedQuery };
  }
  if (kind === 'v5-result') {
    const planRoot = readOwn(
      raw,
      'planRoot',
      'queryReceipt',
      'CORTEX_RECEIPT_MISMATCH'
    );
    const resultRoot = readOwn(
      raw,
      'resultRoot',
      'queryReceipt',
      'CORTEX_RECEIPT_MISMATCH'
    );
    const stateRoot = readOwn(
      raw,
      'stateRoot',
      'queryReceipt',
      'CORTEX_RECEIPT_MISMATCH'
    );
    if (
      typeof planRoot !== 'string' ||
      typeof resultRoot !== 'string' ||
      typeof stateRoot !== 'string'
    ) {
      throw new CortexError(
        'CORTEX_RECEIPT_MISMATCH',
        'V5 retrieval receipt is incomplete.',
        'queryReceipt'
      );
    }
    return {
      kind: 'v5-result',
      planRoot,
      resultRoot,
      stateRoot,
      normalizedQuery,
    };
  }
  if (kind === 'host-retriever') {
    const retrieverRoot = readOwn(
      raw,
      'retrieverRoot',
      'queryReceipt',
      'CORTEX_RECEIPT_MISMATCH'
    );
    if (typeof retrieverRoot !== 'string') {
      throw new CortexError(
        'CORTEX_RECEIPT_MISMATCH',
        'Host retriever receipt is incomplete.',
        'queryReceipt'
      );
    }
    return { kind: 'host-retriever', retrieverRoot, normalizedQuery };
  }
  throw new CortexError(
    'CORTEX_RECEIPT_MISMATCH',
    'Unknown retrieval receipt kind.',
    'queryReceipt'
  );
}

function readEvidence(
  rawEvidence: unknown,
  policy: CortexPolicyV1
): CortexEvidenceRefV1[] {
  const items = snapshotDenseArray(
    rawEvidence,
    policy.maxEvidenceInAnswer,
    'selectedEvidence',
    'CORTEX_TRACE_INVALID',
    'Selected evidence exceeds the answer cap.'
  );
  const ids = new Set<string>();
  const out: CortexEvidenceRefV1[] = [];
  for (const rawItem of items) {
    if (!isPlainRecord(rawItem)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Selected evidence is incomplete.',
        'selectedEvidence'
      );
    }
    const id = readOwn(rawItem, 'id', 'selectedEvidence');
    const excerpt = readOwn(rawItem, 'excerpt', 'selectedEvidence');
    const sourceDigest = readOwn(rawItem, 'sourceDigest', 'selectedEvidence');
    const score = readOwn(rawItem, 'score', 'selectedEvidence');
    const source = readOwn(rawItem, 'source', 'selectedEvidence');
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
    if (ids.has(id)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'Selected evidence ids must be unique.',
        'selectedEvidence'
      );
    }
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
    const snapped: CortexEvidenceRefV1 = { id, score, excerpt, sourceDigest };
    if (source !== undefined) {
      defineOwn(snapped, 'source', source);
    }
    appendOwn(out, snapped);
  }
  return out;
}

function readAnswer(
  rawAnswer: unknown,
  evidence: CortexEvidenceRefV1[],
  policy: CortexPolicyV1
): CortexAnswerV1 {
  if (!isPlainRecord(rawAnswer)) {
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Answer status or text is invalid.',
      'answer'
    );
  }
  const status = readOwn(rawAnswer, 'status', 'answer.status');
  const text = readOwn(rawAnswer, 'text', 'answer.text');
  if (
    typeof status !== 'string' ||
    !ALLOWED_ANSWER_STATUSES.has(status) ||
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
  const ids = new Set<string>();
  const excerpts = new Map<string, string>();
  for (const item of evidence) {
    ids.add(item.id);
    excerpts.set(item.id, item.excerpt);
  }
  const rawClaims = snapshotDenseArray(
    readOwn(rawAnswer, 'claims', 'answer.claims'),
    MAX_ANSWER_ITEMS,
    'answer.claims',
    'CORTEX_TRACE_INVALID',
    'Answer claims, citations, or gaps are missing.'
  );
  const rawCitations = snapshotDenseArray(
    readOwn(rawAnswer, 'citations', 'answer.citations'),
    MAX_ANSWER_ITEMS,
    'answer.citations',
    'CORTEX_TRACE_INVALID',
    'Answer claims, citations, or gaps are missing.'
  );
  const rawGaps = snapshotDenseArray(
    readOwn(rawAnswer, 'gaps', 'answer.gaps'),
    MAX_ANSWER_ITEMS,
    'answer.gaps',
    'CORTEX_TRACE_INVALID',
    'Answer claims, citations, or gaps are missing.'
  );

  const claims: CortexClaimV1[] = [];
  for (const rawClaim of rawClaims) {
    if (!isPlainRecord(rawClaim)) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A claim cites evidence that was not selected.',
        'answer.claims'
      );
    }
    const claimText = readOwn(rawClaim, 'text', 'answer.claims');
    const rawEvIds = snapshotDenseArray(
      readOwn(rawClaim, 'evidenceIds', 'answer.claims'),
      policy.maxEvidenceInAnswer,
      'answer.claims',
      'CORTEX_EVIDENCE_UNBOUND',
      'A claim cites evidence that was not selected.'
    );
    if (typeof claimText !== 'string') {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A claim cites evidence that was not selected.',
        'answer.claims'
      );
    }
    const evidenceIds: string[] = [];
    for (const id of rawEvIds) {
      if (typeof id !== 'string' || !ids.has(id)) {
        throw new CortexError(
          'CORTEX_EVIDENCE_UNBOUND',
          'A claim cites evidence that was not selected.',
          'answer.claims'
        );
      }
      appendOwn(evidenceIds, id);
    }
    appendOwn(claims, { text: claimText, evidenceIds });
  }

  const citations: CortexCitationV1[] = [];
  for (const rawCitation of rawCitations) {
    if (!isPlainRecord(rawCitation)) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A citation does not match selected evidence.',
        'answer.citations'
      );
    }
    const evidenceId = readOwn(
      rawCitation,
      'evidenceId',
      'answer.citations',
      'CORTEX_EVIDENCE_UNBOUND'
    );
    const excerpt = readOwn(
      rawCitation,
      'excerpt',
      'answer.citations',
      'CORTEX_EVIDENCE_UNBOUND'
    );
    if (
      typeof evidenceId !== 'string' ||
      !ids.has(evidenceId) ||
      typeof excerpt !== 'string' ||
      excerpt !== excerpts.get(evidenceId)
    ) {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A citation does not match selected evidence.',
        'answer.citations'
      );
    }
    let citKeys: string[];
    try {
      citKeys = Object.keys(rawCitation);
    } catch {
      throw new CortexError(
        'CORTEX_EVIDENCE_UNBOUND',
        'A citation does not match selected evidence.',
        'answer.citations'
      );
    }
    const snappedCit: Record<string, unknown> = { evidenceId, excerpt };
    for (const key of citKeys) {
      if (key === 'evidenceId' || key === 'excerpt') continue;
      const val = readOwn(rawCitation, key, 'answer.citations');
      if (val !== undefined) {
        defineOwn(
          snappedCit,
          key,
          snapshotKarPlan(val, `answer.citations.${key}`)
        );
      }
    }
    appendOwn(citations, snappedCit as CortexCitationV1);
  }

  const gaps: CortexGapV1[] = [];
  for (const rawGap of rawGaps) {
    if (!isPlainRecord(rawGap)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'A gap is incomplete.',
        'answer.gaps'
      );
    }
    const subquestion = readOwn(rawGap, 'subquestion', 'answer.gaps');
    const reason = readOwn(rawGap, 'reason', 'answer.gaps');
    if (typeof subquestion !== 'string' || typeof reason !== 'string') {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'A gap is incomplete.',
        'answer.gaps'
      );
    }
    appendOwn(gaps, { subquestion, reason });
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
    status: status as CortexAnswerStatus,
    text,
    claims,
    citations,
    gaps,
  };
}

function readKarRefs(rawValue: unknown): KarResultRefV1[] {
  const items = snapshotDenseArray(
    rawValue,
    MAX_KAR_EVALUATIONS,
    'karEvaluations',
    'CORTEX_TRACE_INVALID',
    'karEvaluations must be an array.'
  );
  const out: KarResultRefV1[] = [];
  for (const rawRef of items) {
    if (!isPlainRecord(rawRef)) {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'A KAR reference is incomplete.',
        'karEvaluations'
      );
    }
    const proposition = readOwn(rawRef, 'proposition', 'karEvaluations');
    const status = readOwn(rawRef, 'status', 'karEvaluations');
    const karRoot = readOwn(rawRef, 'karRoot', 'karEvaluations');
    const evidenceSetRoot = readOwn(
      rawRef,
      'evidenceSetRoot',
      'karEvaluations'
    );
    const planDigest = readOwn(rawRef, 'planDigest', 'karEvaluations');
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
    appendOwn(out, {
      proposition,
      status,
      karRoot,
      evidenceSetRoot,
      planDigest,
    });
  }
  return out;
}

function isCreatedAt(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}
