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

export function evaluateCortexKar(session: CortexSession, proposition: string): KarResultRefV1 {
  if (!session || typeof session !== 'object' || Array.isArray(session)) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'prove_or_abstain requires a bound graph and a plan.', 'kar');
  }
  const kar = ownField(session, 'kar') as CortexSession['kar'];
  const plan = ownField(session, 'plan');
  const planDigest = ownField(session, 'planDigest');
  if (!kar || plan === undefined || typeof planDigest !== 'string' || planDigest.length === 0) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'prove_or_abstain requires a bound graph and a plan.', 'kar');
  }
  if (typeof proposition !== 'string') {
    throw new CortexError('CORTEX_POLICY_INVALID', 'Proposition must be a string.', 'proposition');
  }
  const expectedDigest = planDigestOf(plan);
  if (planDigest !== expectedDigest) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'Session planDigest does not match the bound KAR plan.', 'planDigest');
  }
  try {
    const evaluation = evaluateKar(kar, { proposition, plan });
    return {
      proposition,
      status: evaluation.status,
      karRoot: evaluation.certificate.roots.karRoot,
      evidenceSetRoot: evaluation.certificate.roots.evidenceSetRoot,
      planDigest,
    };
  } catch (error) {
    if (error instanceof CortexError) throw error;
    const message = error instanceof KarError || error instanceof Error ? error.message : 'KAR evaluation failed.';
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'kar', error);
  }
}

function isPlainPlanObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    value instanceof Error ||
    value instanceof Promise ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Number ||
    value instanceof String ||
    value instanceof Boolean
  ) {
    return false;
  }
  return true;
}

export function planDigestOf(plan: unknown): string {
  if (!isPlainPlanObject(plan)) {
    throw new CortexError('CORTEX_KAR_UNBOUND', 'KAR plan must be a JSON object.', 'plan');
  }
  try {
    return digest(plan);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'KAR plan could not be canonicalized.';
    throw new CortexError('CORTEX_KAR_UNBOUND', message, 'plan', error);
  }
}
