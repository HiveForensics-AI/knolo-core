import type { KnowledgeExchangeOfferV1 } from '@knolo/core';
import type { ExchangeReceivePolicy } from './config.js';

const hasOwn = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const stringTrim = String.prototype.trim;
const arrayIsArray = Array.isArray;
const reflectApply = Reflect.apply;
const getOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
const defineProperty = Object.defineProperty;
const isSafeInteger = Number.isSafeInteger;
const objectIs = Object.is;

const MAX_POLICY_ARRAY_LENGTH = 10_000;
const MAX_POLICY_STRING_LENGTH = 4_096;

const DENIED = { ok: false, code: 'policy-denied' } as const;

type OwnDataRead = { ok: true; found: boolean; value: unknown } | { ok: false };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  try {
    if (arrayIsArray(value)) {
      return false;
    }
    return reflectApply(objectToString, value, []) === '[object Object]';
  } catch {
    return false;
  }
}

function readOwnDataProperty(
  record: Record<string, unknown>,
  key: string
): OwnDataRead {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = getOwnPropertyDescriptor(record, key);
  } catch {
    return { ok: false };
  }
  if (desc === undefined) {
    return { ok: true, found: false, value: undefined };
  }
  if (
    reflectApply(hasOwn, desc, ['get']) ||
    reflectApply(hasOwn, desc, ['set']) ||
    !reflectApply(hasOwn, desc, ['value'])
  ) {
    return { ok: false };
  }
  return { ok: true, found: true, value: desc.value };
}

function isNonEmptyString(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_POLICY_STRING_LENGTH) {
    return false;
  }
  return reflectApply(stringTrim, value, []).length > 0;
}

function includesExact(list: readonly string[], target: string): boolean {
  for (let index = 0; index < list.length; index += 1) {
    if (list[index] === target) {
      return true;
    }
  }
  return false;
}

function snapshotNonEmptyStringArray(value: unknown): string[] | null {
  try {
    if (!arrayIsArray(value)) {
      return null;
    }
    const length: unknown = value.length;
    if (
      typeof length !== 'number' ||
      !isSafeInteger(length) ||
      objectIs(length, -0) ||
      length < 0 ||
      length > MAX_POLICY_ARRAY_LENGTH
    ) {
      return null;
    }
    const out: string[] = [];
    for (let index = 0; index < length; index += 1) {
      const desc = getOwnPropertyDescriptor(value, String(index));
      if (desc === undefined) {
        return null;
      }
      let item: unknown;
      const hasGetter = reflectApply(hasOwn, desc, ['get']);
      const hasSetter = reflectApply(hasOwn, desc, ['set']);
      if (hasGetter || hasSetter) {
        if (!hasGetter || typeof desc.get !== 'function') {
          return null;
        }
        item = reflectApply(desc.get, value, []);
      } else if (reflectApply(hasOwn, desc, ['value'])) {
        item = desc.value;
      } else {
        return null;
      }
      if (!isNonEmptyString(item)) {
        return null;
      }
      const outDesc = Object.create(null) as PropertyDescriptor;
      outDesc.value = item;
      outDesc.writable = true;
      outDesc.enumerable = true;
      outDesc.configurable = true;
      defineProperty(out, index, outDesc);
    }
    if (value.length !== length) {
      return null;
    }
    return out;
  } catch {
    return null;
  }
}

export function evaluateReceivePolicy(
  policy: ExchangeReceivePolicy,
  offer: Pick<
    KnowledgeExchangeOfferV1,
    'sender' | 'artifactKind' | 'sizeBytes' | 'namespace'
  >
): { ok: true; rule: 'receive' } | { ok: false; code: 'policy-denied' } {
  if (!isPlainRecord(policy) || !isPlainRecord(offer)) {
    return { ...DENIED };
  }
  const sendersField = readOwnDataProperty(policy, 'senders');
  const kindsField = readOwnDataProperty(policy, 'kinds');
  const maxBytesField = readOwnDataProperty(policy, 'maxBytes');
  const namespacesField = readOwnDataProperty(policy, 'namespaces');
  const senderField = readOwnDataProperty(offer, 'sender');
  const artifactKindField = readOwnDataProperty(offer, 'artifactKind');
  const sizeBytesField = readOwnDataProperty(offer, 'sizeBytes');
  const namespaceField = readOwnDataProperty(offer, 'namespace');

  if (
    !sendersField.ok ||
    !kindsField.ok ||
    !maxBytesField.ok ||
    !namespacesField.ok ||
    !senderField.ok ||
    !artifactKindField.ok ||
    !sizeBytesField.ok ||
    !namespaceField.ok
  ) {
    return { ...DENIED };
  }

  const senders = snapshotNonEmptyStringArray(sendersField.value);
  const kinds = snapshotNonEmptyStringArray(kindsField.value);
  const maxBytes = maxBytesField.value;
  const namespaces = snapshotNonEmptyStringArray(namespacesField.value);
  const sender = senderField.value;
  const artifactKind = artifactKindField.value;
  const sizeBytes = sizeBytesField.value;
  const namespace = namespaceField.value;

  if (!senders || !kinds || !namespaces) {
    return { ...DENIED };
  }
  if (!isNonEmptyString(sender) || !includesExact(senders, sender)) {
    return { ...DENIED };
  }
  if (!isNonEmptyString(artifactKind) || !includesExact(kinds, artifactKind)) {
    return { ...DENIED };
  }
  if (
    typeof sizeBytes !== 'number' ||
    !isSafeInteger(sizeBytes) ||
    objectIs(sizeBytes, -0) ||
    sizeBytes < 0 ||
    typeof maxBytes !== 'number' ||
    !isSafeInteger(maxBytes) ||
    objectIs(maxBytes, -0) ||
    maxBytes < 1 ||
    sizeBytes > maxBytes
  ) {
    return { ...DENIED };
  }
  if (namespace !== undefined && !isNonEmptyString(namespace)) {
    return { ...DENIED };
  }
  if (
    namespaces.length > 0 &&
    (namespace === undefined || !includesExact(namespaces, namespace))
  ) {
    return { ...DENIED };
  }
  return { ok: true, rule: 'receive' };
}
