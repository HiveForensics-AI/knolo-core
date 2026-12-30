import { digest } from '../experimental/kar/canonicalize.js';
import { evaluateKar } from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import { CortexError } from './errors.js';
import type { CortexSession } from './session.js';
import type { KarResultRefV1 } from './types.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const WEAK_PROBE: object = Object.create(null);
const NOOP = (): void => {};

type UtilTypesCheck = (value: unknown) => boolean;
type NodeUtilTypes = Partial<Record<string, UtilTypesCheck>>;

const NODE_UTIL_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isMap',
  'isSet',
  'isRegExp',
  'isPromise',
  'isWeakMap',
  'isWeakSet',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isCryptoKey',
  'isKeyObject',
  'isExternal',
] as const;

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { types?: NodeUtilTypes } | NodeUtilTypes | undefined;
      };
    };
    const mod = host.process?.getBuiltinModule?.('node:util') as
      { types?: NodeUtilTypes } | undefined;
    if (mod && typeof mod === 'object' && mod.types) {
      return mod.types;
    }
    const direct = host.process?.getBuiltinModule?.('node:util/types');
    return direct as NodeUtilTypes | undefined;
  } catch {
    return undefined;
  }
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const NODE_UTIL_CHECKS: UtilTypesCheck[] | undefined = (() => {
  if (!NODE_UTIL_TYPES) return undefined;
  const checks: UtilTypesCheck[] = [];
  for (const name of NODE_UTIL_CHECK_NAMES) {
    const fn = NODE_UTIL_TYPES[name];
    if (typeof fn === 'function') checks.push(fn);
  }
  return checks.length > 0 ? checks : undefined;
})();

function getGetter(
  proto: object | undefined,
  key: PropertyKey
): Function | undefined {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const ARRAY_ITER_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next as
  Function | undefined;
const STRING_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next as
  Function | undefined;
const REGEXP_STR_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g))?.next as
  Function | undefined;
const MAP_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(new Map().entries())?.next as
  Function | undefined;
const SET_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(new Set().values())?.next as
  Function | undefined;
const GEN_RETURN = OBJ_GET_PROTOTYPE_OF((function* () {})())?.return as
  Function | undefined;

type BrandProbe = readonly [Function | undefined, readonly unknown[]];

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

const HEADERS_SYM_GETTERS: Function[] = [];
if (typeof Headers === 'function') {
  for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
    const getter = Object.getOwnPropertyDescriptor(Headers.prototype, sym)?.get;
    if (typeof getter === 'function') {
      HEADERS_SYM_GETTERS.push(getter);
    }
  }
}

const ALWAYS_BRAND_PROBES: readonly BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_PROBE],
  ],
  [
    typeof URL === 'function' ? getGetter(URL.prototype, 'href') : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_STR_ITER_NEXT, []],
  [
    typeof DOMException === 'function'
      ? getGetter(DOMException.prototype, 'name')
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? getGetter(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getGetter(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
  [
    typeof EventTarget === 'function'
      ? EventTarget.prototype.removeEventListener
      : undefined,
    ['', null],
  ],
  [
    typeof Blob === 'function' ? getGetter(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? getGetter(TextEncoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? getGetter(TextDecoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  ...HEADERS_SYM_GETTERS.map((fn): BrandProbe => [fn, []]),
  [
    typeof Event === 'function'
      ? getGetter(Event.prototype, 'type')
      : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? getGetter(ReadableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof WritableStream === 'function'
      ? getGetter(WritableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof TransformStream === 'function'
      ? getGetter(TransformStream.prototype, 'readable')
      : undefined,
    [],
  ],
  [typeof Headers === 'function' ? Headers.prototype.has : undefined, ['x']],
  [typeof FormData === 'function' ? FormData.prototype.has : undefined, ['x']],
  [
    typeof Response === 'function'
      ? getGetter(Response.prototype, 'status')
      : undefined,
    [],
  ],
  [
    typeof Request === 'function'
      ? getGetter(Request.prototype, 'url')
      : undefined,
    [],
  ],
  [getIntlMethod('DateTimeFormat', 'resolvedOptions'), []],
  [getIntlMethod('NumberFormat', 'resolvedOptions'), []],
  [getIntlMethod('Collator', 'resolvedOptions'), []],
  [getIntlMethod('PluralRules', 'resolvedOptions'), []],
  [getIntlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
  [getIntlMethod('ListFormat', 'resolvedOptions'), []],
  [getIntlMethod('Segmenter', 'resolvedOptions'), []],
  [getIntlMethod('DisplayNames', 'resolvedOptions'), []],
  [getIntlGetter('Locale', 'baseName'), []],
];

const FALLBACK_BRAND_PROBES: readonly BrandProbe[] = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [WEAK_PROBE]],
  [WeakSet.prototype.has, [WEAK_PROBE]],
  [Promise.prototype.then, [NOOP, NOOP]],
  [getGetter(RegExp.prototype, 'source'), []],
  [getGetter(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getGetter(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [getGetter(DataView.prototype, 'byteLength'), []],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

function runBrandProbes(value: object, probes: readonly BrandProbe[]): boolean {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // Does not carry this built-in slot.
    }
  }
  return false;
}

function hasIntrinsicSlotBrand(value: object): boolean {
  const limitDesc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canZeroLimit = Boolean(limitDesc?.writable);
  const prevLimit = canZeroLimit
    ? (Error as { stackTraceLimit?: unknown }).stackTraceLimit
    : undefined;
  if (canZeroLimit) {
    (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
  }
  try {
    if (!NODE_UTIL_CHECKS && runBrandProbes(value, FALLBACK_BRAND_PROBES)) {
      return true;
    }
    if (runBrandProbes(value, ALWAYS_BRAND_PROBES)) return true;
  } finally {
    if (canZeroLimit) {
      (Error as { stackTraceLimit?: unknown }).stackTraceLimit = prevLimit;
    }
  }
  return false;
}

function hasBuiltinBrand(value: object, slotSafe?: WeakSet<object>): boolean {
  try {
    if (
      ARRAY_IS_ARRAY(value) ||
      ArrayBuffer.isView(value) ||
      value === RegExp.prototype
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Object.getOwnPropertySymbols(value).length > 0) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (NODE_UTIL_CHECKS) {
      for (const check of NODE_UTIL_CHECKS) {
        if (check(value)) return true;
      }
    }
  } catch {
    return true;
  }
  const canCache = Boolean(
    slotSafe &&
    typeof NODE_UTIL_TYPES?.isProxy === 'function' &&
    !NODE_UTIL_TYPES.isProxy(value)
  );
  if (canCache && slotSafe!.has(value)) return false;
  if (hasIntrinsicSlotBrand(value)) return true;
  if (canCache) slotSafe!.add(value);
  return false;
}

function ownField(record: object, key: string): unknown {
  const desc = Object.getOwnPropertyDescriptor(record, key);
  if (!desc) return undefined;
  if (REFLECT_APPLY(HAS_OWN, desc, ['value'])) {
    return desc.value;
  }
  if (typeof desc.get === 'function') {
    return REFLECT_APPLY(desc.get, record, []);
  }
  return undefined;
}

function isPlainObject(
  value: unknown,
  slotSafe?: WeakSet<object>
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value, slotSafe)) return false;
    return true;
  } catch {
    return false;
  }
}

function isCortexErrorValue(error: unknown): error is CortexError {
  try {
    return error instanceof CortexError;
  } catch {
    return false;
  }
}

function safeCortexErrorMessage(error: unknown, fallback: string): string {
  try {
    if (error instanceof KarError || error instanceof Error) {
      const msg = error.message;
      if (typeof msg === 'string' && msg.trim().length > 0) {
        return msg;
      }
    }
  } catch {
    return fallback;
  }
  return fallback;
}

const MAX_KAR_PLAN_DEPTH = 128;
// A valid plan can list every evidence id of a large graph.
const MAX_KAR_PLAN_NODES = 500_000;
// Each object needs built-in slot checks, so objects keep a lower cap.
const MAX_KAR_PLAN_OBJECTS = 25_000;

interface CloneBudget {
  visited: number;
  objects: number;
  slotSafe: WeakSet<object>;
}

function defineOwnDataProperty(
  target: object,
  key: string,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function cloneJsonValue(
  value: unknown,
  seen: Set<object>,
  depth: number,
  budget: CloneBudget
): unknown {
  budget.visited += 1;
  if (budget.visited > MAX_KAR_PLAN_NODES) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan exceeds maximum node budget.',
      'plan'
    );
  }
  if (depth > MAX_KAR_PLAN_DEPTH) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan exceeds maximum nesting depth.',
      'plan'
    );
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan contains a non-canonical number.',
        'plan'
      );
    }
    return value;
  }
  let isArr = false;
  if (value && typeof value === 'object') {
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan could not be inspected.',
        'plan'
      );
    }
  }
  if (isArr) {
    const arr = value as unknown[];
    if (seen.has(arr)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must not contain circular references.',
        'plan'
      );
    }
    let len: number;
    let ownKeyCount: number;
    try {
      if (OBJ_GET_PROTOTYPE_OF(arr) !== Array.prototype) {
        throw new CortexError(
          'CORTEX_KAR_UNBOUND',
          'KAR plan arrays must be plain arrays.',
          'plan'
        );
      }
      len = arr.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new CortexError(
          'CORTEX_KAR_UNBOUND',
          'KAR plan array length is invalid.',
          'plan'
        );
      }
      if (len > MAX_KAR_PLAN_NODES - budget.visited) {
        throw new CortexError(
          'CORTEX_KAR_UNBOUND',
          'KAR plan exceeds maximum node budget.',
          'plan'
        );
      }
      ownKeyCount = Object.keys(arr).length;
    } catch (error) {
      if (isCortexErrorValue(error)) throw error;
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan array could not be inspected.',
        'plan'
      );
    }
    if (ownKeyCount < len) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan arrays must not be sparse.',
        'plan'
      );
    }
    seen.add(arr);
    const out: unknown[] = [];
    try {
      for (let i = 0; i < len; i += 1) {
        let hasIndex: boolean;
        let element: unknown;
        let postLen: unknown;
        try {
          hasIndex = REFLECT_APPLY(HAS_OWN, arr, [i]);
          if (!hasIndex) {
            throw new CortexError(
              'CORTEX_KAR_UNBOUND',
              'KAR plan arrays must not be sparse.',
              'plan'
            );
          }
          element = arr[i];
          postLen = arr.length;
        } catch (error) {
          if (isCortexErrorValue(error)) throw error;
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan array element could not be read.',
            'plan'
          );
        }
        if (!Object.is(postLen, len)) {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan array length mutated during traversal.',
            'plan'
          );
        }
        out.push(cloneJsonValue(element, seen, depth + 1, budget));
      }
      let endLen: unknown;
      try {
        endLen = arr.length;
      } catch {
        throw new CortexError(
          'CORTEX_KAR_UNBOUND',
          'KAR plan array could not be inspected.',
          'plan'
        );
      }
      if (!Object.is(endLen, len)) {
        throw new CortexError(
          'CORTEX_KAR_UNBOUND',
          'KAR plan array length mutated during traversal.',
          'plan'
        );
      }
    } finally {
      seen.delete(arr);
    }
    return out;
  }
  budget.objects += 1;
  if (budget.objects > MAX_KAR_PLAN_OBJECTS) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan exceeds maximum node budget.',
      'plan'
    );
  }
  if (isPlainObject(value, budget.slotSafe)) {
    if (seen.has(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must not contain circular references.',
        'plan'
      );
    }
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan object could not be inspected.',
        'plan'
      );
    }
    if (keys.length > MAX_KAR_PLAN_NODES - budget.visited) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan exceeds maximum node budget.',
        'plan'
      );
    }
    seen.add(value);
    const out: Record<string, unknown> = {};
    try {
      for (const key of keys) {
        let fieldValue: unknown;
        try {
          fieldValue = value[key];
        } catch {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan property getter threw.',
            'plan'
          );
        }
        defineOwnDataProperty(
          out,
          key,
          cloneJsonValue(fieldValue, seen, depth + 1, budget)
        );
      }
    } finally {
      seen.delete(value);
    }
    return out;
  }
  throw new CortexError(
    'CORTEX_KAR_UNBOUND',
    'KAR plan must contain only JSON values.',
    'plan'
  );
}

function snapshotJsonPlan(plan: unknown): Record<string, unknown> {
  const slotSafe = new WeakSet<object>();
  if (!isPlainObject(plan, slotSafe)) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan must be a JSON object.',
      'plan'
    );
  }
  return cloneJsonValue(plan, new Set<object>(), 0, {
    visited: 0,
    objects: 0,
    slotSafe,
  }) as Record<string, unknown>;
}

export function evaluateCortexKar(
  session: CortexSession,
  proposition: string
): KarResultRefV1 {
  if (!isPlainObject(session)) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'prove_or_abstain requires a bound graph and a plan.',
      'kar'
    );
  }
  let kar: CortexSession['kar'];
  let plan: unknown;
  let planDigest: unknown;
  try {
    kar = ownField(session, 'kar') as CortexSession['kar'];
    plan = ownField(session, 'plan');
    planDigest = ownField(session, 'planDigest');
  } catch {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'prove_or_abstain could not read session fields.',
      'kar'
    );
  }
  if (
    !isPlainObject(kar) ||
    plan === undefined ||
    typeof planDigest !== 'string' ||
    planDigest.length === 0
  ) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'prove_or_abstain requires a bound graph and a plan.',
      'kar'
    );
  }
  if (typeof proposition !== 'string') {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Proposition must be a string.',
      'proposition'
    );
  }
  const planSnapshot = snapshotJsonPlan(plan);
  let expectedDigest: string;
  try {
    expectedDigest = digest(planSnapshot);
  } catch (error) {
    if (isCortexErrorValue(error)) throw error;
    const message = safeCortexErrorMessage(
      error,
      'KAR plan could not be canonicalized.'
    );
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
  }
  if (planDigest !== expectedDigest) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'Session planDigest does not match the bound KAR plan.',
      'planDigest'
    );
  }
  try {
    const evaluation = evaluateKar(kar as NonNullable<CortexSession['kar']>, {
      proposition,
      plan: planSnapshot,
    });
    if (
      evaluation.certificate?.roots?.planRoot &&
      evaluation.certificate.roots.planRoot !== planDigest
    ) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR evaluation planRoot does not match the bound session planDigest.',
        'planDigest'
      );
    }
    return {
      proposition,
      status: evaluation.status,
      karRoot: evaluation.certificate.roots.karRoot,
      evidenceSetRoot: evaluation.certificate.roots.evidenceSetRoot,
      planDigest,
    };
  } catch (error) {
    if (isCortexErrorValue(error)) throw error;
    const message = safeCortexErrorMessage(error, 'KAR evaluation failed.');
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'kar', error);
  }
}

export function planDigestOf(plan: unknown): string {
  const snapshot = snapshotJsonPlan(plan);
  try {
    return digest(snapshot);
  } catch (error) {
    if (isCortexErrorValue(error)) throw error;
    const message = safeCortexErrorMessage(
      error,
      'KAR plan could not be canonicalized.'
    );
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
  }
}
