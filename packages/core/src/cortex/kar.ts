import { digest } from '../experimental/kar/canonicalize.js';
import { evaluateKar } from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import { CortexError } from './errors.js';
import type { CortexSession } from './session.js';
import type { KarResultRefV1 } from './types.js';
import { PROMISE_THEN } from '../utils/promise_then.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasIntrinsicSlotBrand(value: object): boolean {
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function hasBuiltinBrand(value: object, slotSafe?: WeakSet<object>): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (slotSafe && slotSafe.has(value)) return false;
  if (hasIntrinsicSlotBrand(value)) return true;
  if (slotSafe) slotSafe.add(value);
  return false;
}

function ownField(record: object, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key])
    ? (record as Record<string, unknown>)[key]
    : undefined;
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

const MAX_KAR_PLAN_DEPTH = 128;
// A valid plan can list every evidence id of a large graph.
const MAX_KAR_PLAN_NODES = 500_000;
// Each object needs the slow built-in slot checks, so objects keep a lower cap.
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
      if (error instanceof CortexError) throw error;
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
        let postLen: number;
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
          if (error instanceof CortexError) throw error;
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan array element could not be read.',
            'plan'
          );
        }
        if (postLen !== len) {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan array length mutated during traversal.',
            'plan'
          );
        }
        out.push(cloneJsonValue(element, seen, depth + 1, budget));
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
    !kar ||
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
    const message =
      error instanceof Error
        ? error.message
        : 'KAR plan could not be canonicalized.';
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
    const evaluation = evaluateKar(kar, { proposition, plan: planSnapshot });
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
    if (error instanceof CortexError) throw error;
    const message =
      error instanceof KarError || error instanceof Error
        ? error.message
        : 'KAR evaluation failed.';
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'kar', error);
  }
}

export function planDigestOf(plan: unknown): string {
  const snapshot = snapshotJsonPlan(plan);
  try {
    return digest(snapshot);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'KAR plan could not be canonicalized.';
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
  }
}
