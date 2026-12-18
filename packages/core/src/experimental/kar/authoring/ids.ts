import { digest } from '../canonicalize.js';
import { CEG_BINDING_DOMAIN, CEG_NODE_DOMAIN, CEG_RELATION_DOMAIN } from './constants.js';

/**
 * Stable compiler identities for `ceg-source-1`.
 * The preimage is canonical JSON. These ids are not KAR certificate roots.
 */

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  if (!hasOwn(record, key)) {
    throw new TypeError(`CEG binding id parts must include own property "${key}".`);
  }
  return record[key];
}

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`${label} must be a string.`);
  }
  return value;
}

function assertNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value;
}

function assertNullableString(value: unknown, label: string): string | null {
  if (value !== null && typeof value !== 'string') {
    throw new TypeError(`${label} must be a string or null.`);
  }
  return value;
}

function compareUtf16(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function cegNodeId(name: string): string {
  return digest({ domain: CEG_NODE_DOMAIN, name: assertNonEmptyString(name, 'name') });
}

export function cegRelationId(from: string, relation: string, to: string): string {
  return digest({
    domain: CEG_RELATION_DOMAIN,
    from: assertString(from, 'from'),
    relation: assertString(relation, 'relation'),
    to: assertString(to, 'to'),
  });
}

export function cegBindingId(parts: {
  nodeId: string;
  evidenceId: string;
  requirements: readonly string[];
  authority: number | null;
  unauthorized: true | null;
  validFrom: string | null;
  validUntil: string | null;
  provenance: string | null;
}): string {
  if (!parts || typeof parts !== 'object' || Array.isArray(parts)) {
    throw new TypeError('CEG binding id parts must be an object.');
  }
  const record = parts as unknown as Record<string, unknown>;
  const nodeId = assertNonEmptyString(ownField(record, 'nodeId'), 'nodeId');
  const evidenceId = assertNonEmptyString(ownField(record, 'evidenceId'), 'evidenceId');
  const rawReqs = ownField(record, 'requirements');
  if (!Array.isArray(rawReqs)) {
    throw new TypeError('requirements must be an array.');
  }
  const requirements: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawReqs.length; i += 1) {
    if (!hasOwn(rawReqs, i)) {
      throw new TypeError(`requirements[${i}] must not be a sparse hole.`);
    }
    const req = assertNonEmptyString(rawReqs[i], `requirements[${i}]`);
    if (seen.has(req)) {
      throw new TypeError(`Duplicate requirement "${req}" in CEG binding id.`);
    }
    seen.add(req);
    requirements.push(req);
  }
  requirements.sort(compareUtf16);
  const authority = ownField(record, 'authority');
  if (
    authority !== null &&
    (typeof authority !== 'number' || !Number.isSafeInteger(authority) || Object.is(authority, -0))
  ) {
    throw new TypeError('authority must be a safe integer (not -0) or null.');
  }
  const unauthorized = ownField(record, 'unauthorized');
  if (unauthorized !== null && unauthorized !== true) {
    throw new TypeError('unauthorized must be true or null.');
  }
  const validFrom = assertNullableString(ownField(record, 'validFrom'), 'validFrom');
  const validUntil = assertNullableString(ownField(record, 'validUntil'), 'validUntil');
  const provenance = assertNullableString(ownField(record, 'provenance'), 'provenance');
  return digest({
    domain: CEG_BINDING_DOMAIN,
    nodeId,
    evidenceId,
    requirements,
    authority,
    unauthorized,
    validFrom,
    validUntil,
    provenance,
  });
}
