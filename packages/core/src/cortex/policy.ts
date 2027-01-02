import { CortexError } from './errors.js';
import type { CortexPolicyV1 } from './types.js';

export const CORTEX_LIMITS = Object.freeze({
  maxRounds: 8,
  maxCandidatesPerRound: 200,
  maxEvidenceInAnswer: 32,
  maxQuestionChars: 4000,
  excerptChars: 500,
  maxAnswerChars: 8000,
  maxReasonChars: 500,
} as const);

export const CORTEX_DEFAULT_POLICY: Readonly<CortexPolicyV1> = Object.freeze({
  maxRounds: 4,
  maxCandidatesPerRound: 80,
  maxEvidenceInAnswer: 12,
  requireCitations: true,
  allowSemanticRerank: false,
  allowAbstain: true,
});

const HAS_OWN = Object.prototype.hasOwnProperty;
const GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const GET_OWN_PROPERTY_NAMES = Object.getOwnPropertyNames;
const GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const GET_PROTOTYPE_OF = Object.getPrototypeOf;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const OBJECT_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const REGEXP_PROTO = RegExp.prototype;
const NOOP = (): void => {};
const SENTINEL_TARGET = {};

type NodeUtilTypes = {
  isNativeError?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
};

type BrandProbe = {
  fn: Function;
  args: readonly unknown[];
};

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule !== 'function') return undefined;
    const utilMod = proc.getBuiltinModule('node:util') as
      { types?: NodeUtilTypes } | undefined;
    if (utilMod && typeof utilMod.types === 'object' && utilMod.types) {
      return utilMod.types;
    }
    const utilTypes = proc.getBuiltinModule('node:util/types') as
      NodeUtilTypes | undefined;
    return utilTypes && typeof utilTypes === 'object' ? utilTypes : undefined;
  } catch {
    return undefined;
  }
}

function getGetter(
  proto: object | null | undefined,
  prop: string
): Function | undefined {
  if (!proto) return undefined;
  return GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
}

function pushProbe(
  out: BrandProbe[],
  fn: Function | undefined,
  args: readonly unknown[] = []
): void {
  if (typeof fn === 'function') {
    out.push({ fn, args });
  }
}

const INTL_OBJ =
  typeof Intl === 'object' && Intl !== null
    ? (Intl as unknown as Record<string, { prototype?: object } | undefined>)
    : undefined;

function getIntlMethod(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  const proto = ctor?.prototype as Record<string, unknown> | undefined;
  return typeof proto?.[prop] === 'function'
    ? (proto[prop] as Function)
    : undefined;
}

function getIntlGetter(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  return ctor?.prototype ? getGetter(ctor.prototype, prop) : undefined;
}

const HOST_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const collect = (factory: () => object): void => {
    try {
      const sample = factory();
      for (const sym of GET_OWN_PROPERTY_SYMBOLS(sample)) {
        syms.add(sym);
      }
    } catch {
      // Optional host API unavailable.
    }
  };
  if (typeof EventTarget === 'function') collect(() => new EventTarget());
  if (typeof Event === 'function') collect(() => new Event('x'));
  if (typeof ReadableStream === 'function') collect(() => new ReadableStream());
  if (typeof WritableStream === 'function') collect(() => new WritableStream());
  if (typeof TransformStream === 'function') {
    collect(() => new TransformStream());
  }
  if (typeof FormData === 'function') collect(() => new FormData());
  if (typeof Response === 'function') collect(() => new Response(''));
  if (typeof Request === 'function') {
    collect(() => new Request('https://example.com'));
  }
  if (typeof AbortController === 'function') {
    collect(() => new AbortController());
    collect(() => new AbortController().signal);
  }
  if (typeof Blob === 'function') collect(() => new Blob([]));
  return [...syms];
})();

const HEADERS_SYM_GETTERS: Function[] = (() => {
  const out: Function[] = [];
  if (typeof Headers === 'function') {
    try {
      for (const sym of GET_OWN_PROPERTY_SYMBOLS(Headers.prototype)) {
        const getter = GET_OWN_PROPERTY_DESCRIPTOR(Headers.prototype, sym)?.get;
        if (typeof getter === 'function') out.push(getter);
      }
    } catch {
      // Optional host API unavailable.
    }
  }
  return out;
})();

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const NODE_UTIL_CHECKS: Array<(value: unknown) => boolean> | null =
  NODE_UTIL_TYPES
    ? ([
        NODE_UTIL_TYPES.isNativeError,
        NODE_UTIL_TYPES.isDate,
        NODE_UTIL_TYPES.isMap,
        NODE_UTIL_TYPES.isSet,
        NODE_UTIL_TYPES.isRegExp,
        NODE_UTIL_TYPES.isPromise,
        NODE_UTIL_TYPES.isWeakMap,
        NODE_UTIL_TYPES.isWeakSet,
        NODE_UTIL_TYPES.isBoxedPrimitive,
        NODE_UTIL_TYPES.isAnyArrayBuffer,
        NODE_UTIL_TYPES.isArrayBufferView,
        NODE_UTIL_TYPES.isArgumentsObject,
        NODE_UTIL_TYPES.isGeneratorObject,
        NODE_UTIL_TYPES.isMapIterator,
        NODE_UTIL_TYPES.isSetIterator,
        NODE_UTIL_TYPES.isModuleNamespaceObject,
        NODE_UTIL_TYPES.isCryptoKey,
        NODE_UTIL_TYPES.isKeyObject,
        NODE_UTIL_TYPES.isExternal,
      ].filter((fn) => typeof fn === 'function') as Array<
        (value: unknown) => boolean
      >)
    : null;

const ALWAYS_BRAND_PROBES: BrandProbe[] = [];
const FALLBACK_BRAND_PROBES: BrandProbe[] = [];

if (typeof WeakRef === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, WeakRef.prototype.deref);
}
if (typeof FinalizationRegistry === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, FinalizationRegistry.prototype.unregister, [
    SENTINEL_TARGET,
  ]);
}
if (typeof URL === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(URL.prototype, 'href'));
}
if (typeof URLSearchParams === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, URLSearchParams.prototype.has, ['']);
}
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF([][Symbol.iterator]()) as { next?: Function } | null)?.next
);
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF(''[Symbol.iterator]()) as { next?: Function } | null)?.next
);
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF(''.matchAll(/a/g)) as { next?: Function } | null)?.next
);
if (typeof DOMException === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(DOMException.prototype, 'name'));
}
if (typeof AbortController === 'function') {
  pushProbe(
    ALWAYS_BRAND_PROBES,
    getGetter(AbortController.prototype, 'signal')
  );
}
if (typeof AbortSignal === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(AbortSignal.prototype, 'aborted'));
}
if (typeof EventTarget === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, EventTarget.prototype.removeEventListener, [
    '__knolo_probe__',
    NOOP,
  ]);
}
if (typeof Event === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Event.prototype, 'type'));
}
if (typeof ReadableStream === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(ReadableStream.prototype, 'locked'));
}
if (typeof WritableStream === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(WritableStream.prototype, 'locked'));
}
if (typeof TransformStream === 'function') {
  pushProbe(
    ALWAYS_BRAND_PROBES,
    getGetter(TransformStream.prototype, 'readable')
  );
}
if (typeof Headers === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, Headers.prototype.has, ['x']);
  for (const getter of HEADERS_SYM_GETTERS) {
    pushProbe(ALWAYS_BRAND_PROBES, getter);
  }
}
if (typeof FormData === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, FormData.prototype.has, ['x']);
}
if (typeof Response === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Response.prototype, 'status'));
}
if (typeof Request === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Request.prototype, 'url'));
}
if (typeof Blob === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Blob.prototype, 'size'));
}
if (typeof TextEncoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextEncoder.prototype, 'encoding'));
}
if (typeof TextDecoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextDecoder.prototype, 'encoding'));
}
for (const intlName of [
  'DateTimeFormat',
  'NumberFormat',
  'Collator',
  'PluralRules',
  'RelativeTimeFormat',
  'ListFormat',
  'Segmenter',
  'DisplayNames',
]) {
  pushProbe(ALWAYS_BRAND_PROBES, getIntlMethod(intlName, 'resolvedOptions'));
}
pushProbe(ALWAYS_BRAND_PROBES, getIntlGetter('Locale', 'baseName'));

if (!NODE_UTIL_CHECKS || NODE_UTIL_CHECKS.length === 0) {
  pushProbe(
    FALLBACK_BRAND_PROBES,
    getGetter(ArrayBuffer.prototype, 'byteLength')
  );
  if (typeof SharedArrayBuffer === 'function') {
    pushProbe(
      FALLBACK_BRAND_PROBES,
      getGetter(SharedArrayBuffer.prototype, 'byteLength')
    );
  }
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(DataView.prototype, 'byteLength'));
  pushProbe(FALLBACK_BRAND_PROBES, Date.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(RegExp.prototype, 'source'));
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Map.prototype, 'size'));
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Set.prototype, 'size'));
  pushProbe(FALLBACK_BRAND_PROBES, WeakMap.prototype.has, [SENTINEL_TARGET]);
  pushProbe(FALLBACK_BRAND_PROBES, WeakSet.prototype.has, [SENTINEL_TARGET]);
  pushProbe(FALLBACK_BRAND_PROBES, String.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Number.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Boolean.prototype.valueOf);
  if (typeof BigInt === 'function') {
    pushProbe(FALLBACK_BRAND_PROBES, BigInt.prototype.valueOf);
  }
  pushProbe(FALLBACK_BRAND_PROBES, Symbol.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Promise.prototype.then, [NOOP, NOOP]);
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Error.prototype, 'stack'));
  pushProbe(
    FALLBACK_BRAND_PROBES,
    (GET_PROTOTYPE_OF(new Map().entries()) as { next?: Function } | null)?.next
  );
  pushProbe(
    FALLBACK_BRAND_PROBES,
    (GET_PROTOTYPE_OF(new Set().values()) as { next?: Function } | null)?.next
  );
  const genProto = GET_PROTOTYPE_OF(
    (function* () {
      yield undefined;
    })()
  ) as { return?: Function } | null;
  pushProbe(FALLBACK_BRAND_PROBES, genProto?.return, [undefined]);
}

function runBrandProbes(probes: readonly BrandProbe[], value: object): boolean {
  if (probes.length === 0) return false;
  const errCtor = Error as unknown as { stackTraceLimit?: number };
  const limitDesc = GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
  const canAdjustLimit = Boolean(
    limitDesc && HAS_OWN.call(limitDesc, 'value') && limitDesc.writable
  );
  const prevLimit = canAdjustLimit ? errCtor.stackTraceLimit : undefined;
  if (canAdjustLimit) {
    errCtor.stackTraceLimit = 0;
  }
  try {
    for (let i = 0; i < probes.length; i += 1) {
      const probe = probes[i];
      try {
        REFLECT_APPLY(probe.fn, value, probe.args);
        return true;
      } catch {
        // Expected when value lacks the probed internal slot.
      }
    }
    return false;
  } finally {
    if (canAdjustLimit) {
      errCtor.stackTraceLimit = prevLimit;
    }
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ARRAY_BUFFER_IS_VIEW(value) || value === REGEXP_PROTO) return true;
  if (value instanceof Error) return true;
  for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
    if (HAS_OWN.call(value, HOST_BRAND_SYMBOLS[i])) return true;
  }
  if (NODE_UTIL_CHECKS && NODE_UTIL_CHECKS.length > 0) {
    for (let i = 0; i < NODE_UTIL_CHECKS.length; i += 1) {
      if (NODE_UTIL_CHECKS[i](value)) return true;
    }
  } else if (runBrandProbes(FALLBACK_BRAND_PROBES, value)) {
    return true;
  }
  return runBrandProbes(ALWAYS_BRAND_PROBES, value);
}

function isBuiltInNonRecord(value: object): boolean {
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = GET_PROTOTYPE_OF(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = GET_PROTOTYPE_OF(cursor);
    }
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
    return hasBuiltinBrand(value);
  } catch {
    return true;
  }
}

const ALLOWED_POLICY_KEYS = new Set<string>([
  'maxRounds',
  'maxCandidatesPerRound',
  'maxEvidenceInAnswer',
  'requireCitations',
  'allowSemanticRerank',
  'allowAbstain',
]);

function isCortexError(error: unknown): error is CortexError {
  try {
    return error instanceof CortexError;
  } catch {
    return false;
  }
}

function assertPolicyObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }
  let keys: string[];
  try {
    if (ARRAY_IS_ARRAY(value) || isBuiltInNonRecord(value)) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        'Policy must be an object.',
        'policy'
      );
    }
    keys = Object.keys(value);
  } catch (error) {
    if (isCortexError(error)) throw error;
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!ALLOWED_POLICY_KEYS.has(key)) {
      throw new CortexError(
        'CORTEX_POLICY_INVALID',
        `Unknown policy field: ${key}.`,
        key
      );
    }
  }
  return value as Record<string, unknown>;
}

function ownField<K extends keyof CortexPolicyV1>(
  record: Record<string, unknown>,
  key: K
): unknown {
  try {
    const desc = GET_OWN_PROPERTY_DESCRIPTOR(record, key);
    if (!desc) return undefined;
    if (HAS_OWN.call(desc, 'value')) return desc.value;
    if (typeof desc.get === 'function') {
      return REFLECT_APPLY(desc.get, record, []);
    }
    return undefined;
  } catch {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `Policy field ${String(key)} could not be read.`,
      String(key)
    );
  }
}

function ownFieldOrDefault<K extends keyof CortexPolicyV1>(
  record: Record<string, unknown>,
  key: K
): unknown {
  const value = ownField(record, key);
  return value !== undefined ? value : CORTEX_DEFAULT_POLICY[key];
}

export function resolveCortexPolicy(
  input: Partial<CortexPolicyV1> = {}
): CortexPolicyV1 {
  const record = assertPolicyObject(input);
  const policy = {
    maxRounds: ownFieldOrDefault(record, 'maxRounds'),
    maxCandidatesPerRound: ownFieldOrDefault(record, 'maxCandidatesPerRound'),
    maxEvidenceInAnswer: ownFieldOrDefault(record, 'maxEvidenceInAnswer'),
    requireCitations: ownFieldOrDefault(record, 'requireCitations'),
    allowSemanticRerank: ownFieldOrDefault(record, 'allowSemanticRerank'),
    allowAbstain: ownFieldOrDefault(record, 'allowAbstain'),
  } as CortexPolicyV1;
  return validateCortexPolicy(policy);
}

export function validateCortexPolicy(policy: CortexPolicyV1): CortexPolicyV1 {
  const record = assertPolicyObject(policy);
  const maxRounds = ownField(record, 'maxRounds') as number;
  const maxCandidatesPerRound = ownField(
    record,
    'maxCandidatesPerRound'
  ) as number;
  const maxEvidenceInAnswer = ownField(record, 'maxEvidenceInAnswer') as number;
  const requireCitations = ownField(record, 'requireCitations') as boolean;
  const allowSemanticRerank = ownField(
    record,
    'allowSemanticRerank'
  ) as boolean;
  const allowAbstain = ownField(record, 'allowAbstain') as boolean;
  assertInteger(maxRounds, 1, CORTEX_LIMITS.maxRounds, 'maxRounds');
  assertInteger(
    maxCandidatesPerRound,
    1,
    CORTEX_LIMITS.maxCandidatesPerRound,
    'maxCandidatesPerRound'
  );
  assertInteger(
    maxEvidenceInAnswer,
    1,
    CORTEX_LIMITS.maxEvidenceInAnswer,
    'maxEvidenceInAnswer'
  );
  assertBoolean(requireCitations, 'requireCitations');
  assertBoolean(allowSemanticRerank, 'allowSemanticRerank');
  assertBoolean(allowAbstain, 'allowAbstain');
  return {
    maxRounds,
    maxCandidatesPerRound,
    maxEvidenceInAnswer,
    requireCitations,
    allowSemanticRerank,
    allowAbstain,
  };
}

export function normalizeCortexQuestion(question: string): string {
  if (typeof question !== 'string') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question must be a string.',
      'question'
    );
  }
  const normalized = question.trim().replace(/\s+/gu, ' ');
  if (!normalized)
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question is empty.',
      'question'
    );
  if (normalized.length > CORTEX_LIMITS.maxQuestionChars) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Question exceeds 4000 characters.',
      'question'
    );
  }
  return normalized;
}

function assertInteger(
  value: number,
  min: number,
  max: number,
  path: string
): void {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    Object.is(value, -0) ||
    value < min ||
    value > max
  ) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${path} must be an integer from ${min} to ${max}.`,
      path
    );
  }
}

function assertBoolean(value: boolean, path: string): void {
  if (typeof value !== 'boolean') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      `${path} must be a boolean.`,
      path
    );
  }
}
