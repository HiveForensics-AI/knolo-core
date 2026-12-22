import { canonicalize } from './canonicalize.js';
import { evaluate } from './evaluate.js';
import type { KarResult } from './types.js';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function verify(image: unknown, graph: unknown, query: unknown, plan: unknown, claimed: KarResult): { ok: boolean; reason: string } {
  const actual = evaluate(image, graph, query, plan);
  if (!isPlainRecord(claimed)) {
    return { ok: false, reason: 'claimed result must be a plain object' };
  }
  let actualCanonical: string;
  let claimedCanonical: string;
  try {
    actualCanonical = canonicalize(actual);
    claimedCanonical = canonicalize(claimed);
  } catch {
    return { ok: false, reason: 'claimed result could not be canonicalized' };
  }
  if (actualCanonical !== claimedCanonical) {
    const claimedStatus = typeof claimed.status === 'string' ? claimed.status : 'unknown';
    return { ok: false, reason: `status ${actual.status} did not match ${claimedStatus}` };
  }
  return { ok: true, reason: '' };
}
