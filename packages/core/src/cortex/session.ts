import { digest } from '../experimental/kar/canonicalize.js';
import {
  createKarSession,
  type KarSession,
} from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import { CortexError } from './errors.js';
import { resolveCortexPolicy } from './policy.js';
import {
  mountCortexImage,
  type CortexMounted,
  type CortexRetriever,
} from './retrieve.js';
import type {
  CortexImageIdentity,
  CortexMode,
  CortexPolicyV1,
} from './types.js';

export type CortexModelAdapter = {
  planQuestion?: (input: {
    question: string;
    mode: CortexMode;
  }) => CortexPlanOutput | Promise<CortexPlanOutput>;
  selectEvidence?: (
    input: CortexSelectInput
  ) => CortexSelectOutput | Promise<CortexSelectOutput>;
  refineQuery?: (
    input: CortexRefineInput
  ) => CortexRefineOutput | Promise<CortexRefineOutput>;
  synthesizeAnswer?: (
    input: CortexSynthesizeInput
  ) => CortexSynthesizeOutput | Promise<CortexSynthesizeOutput>;
};

export type CortexPlanOutput = { subquestions: string[] };
export type CortexSelectInput = {
  question: string;
  round: number;
  query: string;
  hits: Array<{ id: string; score: number; excerpt: string; source?: string }>;
};
export type CortexSelectOutput = {
  selectedIds: string[];
  rejected?: Array<{ id: string; reason: string }>;
  reason: string;
};
export type CortexRefineInput = {
  question: string;
  gaps: Array<{ subquestion: string; reason: string }>;
  previousQueries: string[];
};
export type CortexRefineOutput = { query: string; reason: string };
export type CortexSynthesizeInput = {
  question: string;
  mode: CortexMode;
  evidence: Array<{ id: string; excerpt: string; source?: string }>;
};
export type CortexSynthesizeOutput = {
  text: string;
  claims?: Array<{ text: string; evidenceIds: string[] }>;
  citations?: Array<{ evidenceId: string }>;
  gaps?: Array<{ subquestion: string; reason: string }>;
};

export type CortexSession = {
  readonly image: CortexImageIdentity;
  readonly policy: CortexPolicyV1;
  readonly mounted: CortexMounted;
  readonly kar?: KarSession;
  readonly plan?: unknown;
  readonly planDigest?: string;
  readonly model?: CortexModelAdapter;
  readonly retriever?: CortexRetriever;
};

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const NOOP = (): void => {};
const PROBE_TOKEN: object = Object.create(null);

const MAX_PLAN_DEPTH = 128;
const MAX_PLAN_NODES = 500_000;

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
    [PROBE_TOKEN],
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
  [WeakMap.prototype.has, [PROBE_TOKEN]],
  [WeakSet.prototype.has, [PROBE_TOKEN]],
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

function hasBuiltinBrand(value: object): boolean {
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

function readOwnFieldSingle(record: object, key: string): unknown {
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

export async function createCortexSession(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  retriever?: CortexRetriever;
  model?: CortexModelAdapter;
  policy?: Partial<CortexPolicyV1>;
  plan?: unknown;
}): Promise<CortexSession> {
  if (!isPlainPlanObject(input)) {
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      'Cortex session input must be a plain object.'
    );
  }
  let rawPolicy: unknown;
  let rawImage: unknown;
  let rawModel: unknown;
  let rawRetriever: unknown;
  try {
    rawPolicy = readOwnFieldSingle(input, 'policy');
    rawImage = readOwnFieldSingle(input, 'image');
    rawModel = readOwnFieldSingle(input, 'model');
    rawRetriever = readOwnFieldSingle(input, 'retriever');
  } catch (error) {
    if (isCortexErrorValue(error)) throw error;
    throw new CortexError(
      'CORTEX_POLICY_INVALID',
      safeCortexErrorMessage(error, 'Cortex session input is not accessible.')
    );
  }
  const policy = resolveCortexPolicy(
    rawPolicy as Partial<CortexPolicyV1> | undefined
  );
  const mounted = mountCortexImage(rawImage as Uint8Array | ArrayBuffer);
  const image: CortexImageIdentity = { ...mounted.image };
  let kar: KarSession | undefined;
  let rawGraph: unknown;
  let hasGraph = false;
  try {
    rawGraph = readOwnFieldSingle(input, 'graph');
    hasGraph = rawGraph !== undefined;
    if (hasGraph) {
      kar = createKarSession({
        image: mounted.bytes,
        graph: parseGraph(rawGraph),
      });
    }
  } catch (error) {
    if (isCortexErrorValue(error)) throw error;
    const message = safeCortexErrorMessage(
      error,
      'KAR graph is not bound to this image.'
    );
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'graph', error);
  }
  if (kar) {
    image.knowledgeRoot = kar.roots.knowledgeRoot;
  }
  let plan: Record<string, unknown> | undefined;
  let planDigest: string | undefined;
  let rawPlan: unknown;
  try {
    rawPlan = readOwnFieldSingle(input, 'plan');
  } catch (error) {
    if (isCortexErrorValue(error)) throw error;
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      safeCortexErrorMessage(error, 'KAR plan could not be read.'),
      'plan',
      error
    );
  }
  if (rawPlan !== undefined) {
    plan = snapshotPlan(rawPlan);
    try {
      planDigest = digest(plan);
    } catch (error) {
      if (isCortexErrorValue(error)) throw error;
      const message = safeCortexErrorMessage(
        error,
        'KAR plan could not be canonicalized.'
      );
      throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
    }
  }
  return {
    image,
    policy,
    mounted: { ...mounted, image },
    ...(kar ? { kar } : {}),
    ...(plan !== undefined && planDigest !== undefined
      ? { plan, planDigest }
      : {}),
    model: rawModel as CortexModelAdapter | undefined,
    retriever: rawRetriever as CortexRetriever | undefined,
  };
}

function isPlainPlanObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function clonePlanValue(
  value: unknown,
  seen: Set<object>,
  depth: number,
  budget: { visited: number }
): unknown {
  budget.visited += 1;
  if (budget.visited > MAX_PLAN_NODES) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan exceeds maximum node budget.',
      'plan'
    );
  }
  if (depth > MAX_PLAN_DEPTH) {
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
    if (!Number.isFinite(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan contains a non-finite number.',
        'plan'
      );
    }
    return Object.is(value, -0) ? 0 : value;
  }
  let isArr = false;
  if (value && typeof value === 'object') {
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must contain only JSON values.',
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
    let len: unknown;
    let ownKeyCount: number;
    try {
      const proto = OBJ_GET_PROTOTYPE_OF(arr);
      if (proto !== Array.prototype) {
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
      if (len > MAX_PLAN_NODES - budget.visited) {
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
            safeCortexErrorMessage(
              error,
              'KAR plan array element could not be read.'
            ),
            'plan',
            error
          );
        }
        if (!Object.is(postLen, len)) {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan array length mutated during traversal.',
            'plan'
          );
        }
        out.push(clonePlanValue(element, seen, depth + 1, budget));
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
  if (isPlainPlanObject(value)) {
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
    } catch (error) {
      if (isCortexErrorValue(error)) throw error;
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        safeCortexErrorMessage(
          error,
          'KAR plan object could not be inspected.'
        ),
        'plan',
        error
      );
    }
    if (keys.length > MAX_PLAN_NODES - budget.visited) {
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
        } catch (error) {
          if (isCortexErrorValue(error)) throw error;
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            safeCortexErrorMessage(error, 'KAR plan property getter threw.'),
            'plan',
            error
          );
        }
        const cloned = clonePlanValue(fieldValue, seen, depth + 1, budget);
        Object.defineProperty(out, key, {
          value: cloned,
          enumerable: true,
          writable: true,
          configurable: true,
        });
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

function snapshotPlan(plan: unknown): Record<string, unknown> {
  try {
    if (!isPlainPlanObject(plan)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must be a JSON object.',
        'plan'
      );
    }
    return clonePlanValue(plan, new Set<object>(), 0, {
      visited: 0,
    }) as Record<string, unknown>;
  } catch (error) {
    if (isCortexErrorValue(error)) throw error;
    const message = safeCortexErrorMessage(
      error,
      'KAR plan must contain only JSON values.'
    );
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
  }
}

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;
const typedArrayCopyWithin = typedArrayPrototype.copyWithin as (
  target: number,
  start: number,
  end?: number
) => unknown;
const uint8Set = Uint8Array.prototype.set;

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    REFLECT_APPLY(arrayBufferByteLengthGetter, value, []);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    REFLECT_APPLY(sharedArrayBufferByteLengthGetter, value, []);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  try {
    if (arrayBufferDetachedGetter) {
      return Boolean(REFLECT_APPLY(arrayBufferDetachedGetter, buffer, []));
    }
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  try {
    if (!ArrayBuffer.isView(value)) return null;
    if (
      !typedArrayTagGetter ||
      REFLECT_APPLY(typedArrayTagGetter, value, []) !== 'Uint8Array'
    ) {
      return null;
    }
    // O(1) ValidateTypedArray: throws TypeError on detached or shrunk OOB RAB views.
    REFLECT_APPLY(typedArrayCopyWithin, value, [0, 0, 0]);
    const buffer = typedArrayBufferGetter
      ? (REFLECT_APPLY(typedArrayBufferGetter, value, []) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(REFLECT_APPLY(typedArrayByteOffsetGetter, value, []))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(REFLECT_APPLY(typedArrayByteLengthGetter, value, []))
      : (value as Uint8Array).byteLength;
    const copy = new Uint8Array(byteLength);
    REFLECT_APPLY(uint8Set, copy, [
      new Uint8Array(buffer, byteOffset, byteLength),
    ]);
    return copy;
  } catch {
    return null;
  }
}

function parseGraph(graph: unknown): unknown {
  if (typeof graph === 'string') return JSON.parse(graph) as unknown;
  let isView = false;
  if (graph && typeof graph === 'object') {
    try {
      isView = ArrayBuffer.isView(graph);
    } catch {
      isView = false;
    }
  }
  if (isView) {
    const copied = copyNonDetachedUint8Array(graph);
    if (!copied) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR graph bytes must be a non-detached Uint8Array.',
        'graph'
      );
    }
    return JSON.parse(decodeGraphBytes(copied)) as unknown;
  }
  return graph;
}

function decodeGraphBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR graph bytes are not valid UTF-8.',
      'graph',
      error
    );
  }
}
