import { digest } from '../experimental/kar/canonicalize.js';
import { evaluateKar } from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import { CortexError } from './errors.js';
import type { CortexSession } from './session.js';
import type { KarResultRefV1 } from './types.js';

function ownField(record: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}

const OBJECT_TO_STRING = Object.prototype.toString;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const EXOTIC_BRAND_CHECKS: readonly ((value: object) => void)[] = [
  (v) => Date.prototype.getTime.call(v),
  ...(REGEXP_SOURCE ? [(v: object) => REGEXP_SOURCE.call(v)] : []),
  (v) => Map.prototype.has.call(v, undefined),
  (v) => Set.prototype.has.call(v, undefined),
  (v) => WeakMap.prototype.has.call(v, {}),
  (v) => WeakSet.prototype.has.call(v, {}),
  (v) => Number.prototype.valueOf.call(v),
  (v) => String.prototype.valueOf.call(v),
  (v) => Boolean.prototype.valueOf.call(v),
  (v) => BigInt.prototype.valueOf.call(v),
  (v) => Symbol.prototype.valueOf.call(v),
];

function hasExoticInternalSlot(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  const isErrorFn = (Error as unknown as { isError?: (input: unknown) => boolean }).isError;
  if (typeof isErrorFn === 'function' && isErrorFn(value)) return true;
  if (
    !Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag) &&
    OBJECT_TO_STRING.call(value) !== '[object Object]'
  ) {
    return true;
  }
  for (const check of EXOTIC_BRAND_CHECKS) {
    try {
      check(value);
      return true;
    } catch {
      // expected TypeError on plain objects
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticInternalSlot(value);
}

const MAX_KAR_PLAN_DEPTH = 128;
const MAX_KAR_PLAN_NODES = 50_000;

function cloneJsonValue(
  value: unknown,
  seen: Set<object>,
  depth: number,
  budget: { remaining: number }
): unknown {
  budget.remaining -= 1;
  if (budget.remaining < 0) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan exceeds maximum node count.',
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
    if (!Number.isFinite(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan contains a non-finite number.',
        'plan'
      );
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must not contain circular references.',
        'plan'
      );
    }
    const len = value.length;
    if (len > budget.remaining) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan exceeds maximum node count.',
        'plan'
      );
    }
    seen.add(value);
    const out: unknown[] = [];
    try {
      for (let i = 0; i < len; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan arrays must not be sparse.',
            'plan'
          );
        }
        const entry = value[i];
        if (value.length !== len) {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan array mutated during snapshot.',
            'plan'
          );
        }
        out.push(cloneJsonValue(entry, seen, depth + 1, budget));
      }
    } finally {
      seen.delete(value);
    }
    return out;
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan must not contain circular references.',
        'plan'
      );
    }
    const keys = Object.keys(value);
    if (keys.length > budget.remaining) {
      throw new CortexError(
        'CORTEX_KAR_UNBOUND',
        'KAR plan exceeds maximum node count.',
        'plan'
      );
    }
    seen.add(value);
    const out: Record<string, unknown> = {};
    try {
      for (const key of keys) {
        Object.defineProperty(out, key, {
          value: cloneJsonValue(value[key], seen, depth + 1, budget),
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

function snapshotJsonPlan(plan: unknown): Record<string, unknown> {
  if (!isPlainObject(plan)) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'KAR plan must be a JSON object.',
      'plan'
    );
  }
  return cloneJsonValue(plan, new Set<object>(), 0, {
    remaining: MAX_KAR_PLAN_NODES,
  }) as Record<string, unknown>;
}

export function evaluateCortexKar(
  session: CortexSession,
  proposition: string
): KarResultRefV1 {
  if (!session || typeof session !== 'object' || Array.isArray(session)) {
    throw new CortexError(
      'CORTEX_KAR_UNBOUND',
      'prove_or_abstain requires a bound graph and a plan.',
      'kar'
    );
  }
  const kar = ownField(session, 'kar') as CortexSession['kar'];
  const plan = ownField(session, 'plan');
  const planDigest = ownField(session, 'planDigest');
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
