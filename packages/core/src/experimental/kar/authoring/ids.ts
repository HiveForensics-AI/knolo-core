import { digest } from '../canonicalize.js';
import { CEG_BINDING_DOMAIN, CEG_NODE_DOMAIN, CEG_RELATION_DOMAIN } from './constants.js';

/**
 * Stable compiler identities for `ceg-source-1`.
 * The preimage is canonical JSON. These ids are not KAR certificate roots.
 */

function ownProp(record: Record<string, unknown>, key: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(record, key)) {
    throw new TypeError(`Missing own CEG binding id field: ${key}.`);
  }
  return record[key];
}

function compareUtf16(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function cegNodeId(name: string): string {
  if (typeof name !== 'string' || name.length === 0) {
    throw new TypeError('CEG node name must be a non-empty string.');
  }
  return digest({ domain: CEG_NODE_DOMAIN, name });
}

export function cegRelationId(from: string, relation: string, to: string): string {
  if (
    typeof from !== 'string' ||
    typeof relation !== 'string' ||
    typeof to !== 'string'
  ) {
    throw new TypeError('CEG relation id components must be strings.');
  }
  return digest({ domain: CEG_RELATION_DOMAIN, from, relation, to });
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
  const record = parts as Record<string, unknown>;
  const nodeId = ownProp(record, 'nodeId');
  const evidenceId = ownProp(record, 'evidenceId');
  const rawRequirements = ownProp(record, 'requirements');
  const authority = ownProp(record, 'authority');
  const unauthorized = ownProp(record, 'unauthorized');
  const validFrom = ownProp(record, 'validFrom');
  const validUntil = ownProp(record, 'validUntil');
  const provenance = ownProp(record, 'provenance');

  if (typeof nodeId !== 'string' || nodeId.length === 0) {
    throw new TypeError('CEG binding nodeId must be a non-empty string.');
  }
  if (typeof evidenceId !== 'string' || evidenceId.length === 0) {
    throw new TypeError('CEG binding evidenceId must be a non-empty string.');
  }
  if (!Array.isArray(rawRequirements)) {
    throw new TypeError('CEG binding requirements must be an array of strings.');
  }
  const requirements: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawRequirements.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawRequirements, i)) {
      throw new TypeError('CEG binding requirements must not be sparse.');
    }
    const item = rawRequirements[i];
    if (typeof item !== 'string' || item.length === 0 || seen.has(item)) {
      throw new TypeError('CEG binding requirements must be unique non-empty strings.');
    }
    seen.add(item);
    requirements.push(item);
  }
  requirements.sort(compareUtf16);

  if (
    authority !== null &&
    (typeof authority !== 'number' ||
      !Number.isSafeInteger(authority) ||
      Object.is(authority, -0))
  ) {
    throw new TypeError('CEG binding authority must be null or a safe integer.');
  }
  if (unauthorized !== null && unauthorized !== true) {
    throw new TypeError('CEG binding unauthorized must be true or null.');
  }
  if (validFrom !== null && typeof validFrom !== 'string') {
    throw new TypeError('CEG binding validFrom must be a string or null.');
  }
  if (validUntil !== null && typeof validUntil !== 'string') {
    throw new TypeError('CEG binding validUntil must be a string or null.');
  }
  if (provenance !== null && typeof provenance !== 'string') {
    throw new TypeError('CEG binding provenance must be a string or null.');
  }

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
