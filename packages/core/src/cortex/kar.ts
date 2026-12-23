import { digest } from '../experimental/kar/canonicalize.js';
import { evaluateKar } from '../experimental/kar/session.js';
import { KarError } from '../experimental/kar/types.js';
import { CortexError } from './errors.js';
import type { CortexSession } from './session.js';
import type { KarResultRefV1 } from './types.js';

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isWeakRefOrFinalizationRegistry(value: object): boolean {
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function ownField(record: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && !isWeakRefOrFinalizationRegistry(value);
}

const MAX_KAR_PLAN_DEPTH = 128;

function cloneJsonValue(
  value: unknown,
  seen: Set<object>,
  depth: number
): unknown {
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
    seen.add(value);
    const out: unknown[] = [];
    try {
      for (let i = 0; i < value.length; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          throw new CortexError(
            'CORTEX_KAR_UNBOUND',
            'KAR plan arrays must not be sparse.',
            'plan'
          );
        }
        out.push(cloneJsonValue(value[i], seen, depth + 1));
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
    seen.add(value);
    const out: Record<string, unknown> = {};
    try {
      for (const key of Object.keys(value)) {
        Object.defineProperty(out, key, {
          value: cloneJsonValue(value[key], seen, depth + 1),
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
  return cloneJsonValue(plan, new Set<object>(), 0) as Record<string, unknown>;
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
