import { canonicalize } from './canonicalize.js';
import { evaluate } from './evaluate.js';
import type { KarResult } from './types.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return true;
  } catch {
    return false;
  }
}

export function verify(
  image: unknown,
  graph: unknown,
  query: unknown,
  plan: unknown,
  claimed: KarResult,
): { ok: boolean; reason: string } {
  if (!isPlainRecord(claimed)) {
    return { ok: false, reason: 'claimed result must be a plain object' };
  }
  let actual: KarResult;
  let actualCanonical: string;
  let claimedCanonical: string;
  let claimedStatus: string;
  try {
    const rawStatus = REFLECT_APPLY(HAS_OWN, claimed, ['status'])
      ? claimed.status
      : undefined;
    if (typeof rawStatus !== 'string') {
      return { ok: false, reason: 'claimed result is missing own string status' };
    }
    claimedStatus = rawStatus;
    claimedCanonical = canonicalize(claimed);
    actual = evaluate(image, graph, query, plan);
    actualCanonical = canonicalize(actual);
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'verification failed',
    };
  }
  if (actualCanonical !== claimedCanonical) {
    return { ok: false, reason: `status ${actual.status} did not match ${claimedStatus}` };
  }
  return { ok: true, reason: '' };
}
