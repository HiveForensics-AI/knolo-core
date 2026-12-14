import type { KnowledgeExchangeOfferV1 } from '@knolo/core';
import type { ExchangeReceivePolicy } from './config.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonEmptyStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isNonEmptyString);
}

export function evaluateReceivePolicy(
  policy: ExchangeReceivePolicy,
  offer: Pick<
    KnowledgeExchangeOfferV1,
    'sender' | 'artifactKind' | 'sizeBytes' | 'namespace'
  >
): { ok: true; rule: 'receive' } | { ok: false; code: 'policy-denied' } {
  if (!isRecord(policy) || !isRecord(offer)) {
    return { ok: false, code: 'policy-denied' };
  }
  const senders = ownProperty(policy, 'senders');
  const kinds = ownProperty(policy, 'kinds');
  const maxBytes = ownProperty(policy, 'maxBytes');
  const namespaces = ownProperty(policy, 'namespaces');
  const sender = ownProperty(offer, 'sender');
  const artifactKind = ownProperty(offer, 'artifactKind');
  const sizeBytes = ownProperty(offer, 'sizeBytes');
  const namespace = ownProperty(offer, 'namespace');

  if (!isNonEmptyStringArray(senders) || !isNonEmptyStringArray(kinds)) {
    return { ok: false, code: 'policy-denied' };
  }
  if (!Array.isArray(namespaces) || !namespaces.every(isNonEmptyString)) {
    return { ok: false, code: 'policy-denied' };
  }
  if (!isNonEmptyString(sender) || !senders.includes(sender)) {
    return { ok: false, code: 'policy-denied' };
  }
  if (!isNonEmptyString(artifactKind) || !kinds.includes(artifactKind)) {
    return { ok: false, code: 'policy-denied' };
  }
  if (
    typeof sizeBytes !== 'number' ||
    !Number.isSafeInteger(sizeBytes) ||
    sizeBytes < 0 ||
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    sizeBytes > maxBytes
  ) {
    return { ok: false, code: 'policy-denied' };
  }
  if (namespace !== undefined && !isNonEmptyString(namespace)) {
    return { ok: false, code: 'policy-denied' };
  }
  if (
    namespaces.length > 0 &&
    (namespace === undefined || !namespaces.includes(namespace))
  ) {
    return { ok: false, code: 'policy-denied' };
  }
  return { ok: true, rule: 'receive' };
}
