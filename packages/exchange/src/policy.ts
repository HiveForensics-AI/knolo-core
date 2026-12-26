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

const CONTROL_CHAR = /[\u0000-\u001F\u007F-\u009F]/;

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isNonEmptyString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !CONTROL_CHAR.test(value) &&
    !hasLoneSurrogate(value)
  );
}

function snapshotNonEmptyStringArray(value: unknown): string[] | null {
  let length: number;
  try {
    if (!Array.isArray(value)) {
      return null;
    }
    length = value.length;
  } catch {
    return null;
  }
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    Object.is(length, -0) ||
    length < 0
  ) {
    return null;
  }
  const out: string[] = [];
  for (let index = 0; index < length; index += 1) {
    let item: unknown;
    try {
      if (value.length !== length) {
        return null;
      }
      if (!Object.prototype.hasOwnProperty.call(value, index)) {
        return null;
      }
      item = value[index];
      if (value.length !== length) {
        return null;
      }
    } catch {
      return null;
    }
    if (!isNonEmptyString(item)) {
      return null;
    }
    out.push(item);
  }
  try {
    if (value.length !== length) {
      return null;
    }
  } catch {
    return null;
  }
  return out;
}

export function evaluateReceivePolicy(
  policy: ExchangeReceivePolicy,
  offer: Pick<
    KnowledgeExchangeOfferV1,
    'sender' | 'artifactKind' | 'sizeBytes' | 'namespace'
  >
): { ok: true; rule: 'receive' } | { ok: false; code: 'policy-denied' } {
  try {
    if (!isRecord(policy) || !isRecord(offer)) {
      return { ok: false, code: 'policy-denied' };
    }
    const senders = snapshotNonEmptyStringArray(ownProperty(policy, 'senders'));
    const kinds = snapshotNonEmptyStringArray(ownProperty(policy, 'kinds'));
    const maxBytes = ownProperty(policy, 'maxBytes');
    const namespaces = snapshotNonEmptyStringArray(
      ownProperty(policy, 'namespaces')
    );
    const sender = ownProperty(offer, 'sender');
    const artifactKind = ownProperty(offer, 'artifactKind');
    const sizeBytes = ownProperty(offer, 'sizeBytes');
    const namespace = ownProperty(offer, 'namespace');

    if (!senders || !kinds || !namespaces) {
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
      Object.is(sizeBytes, -0) ||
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
  } catch {
    return { ok: false, code: 'policy-denied' };
  }
}
