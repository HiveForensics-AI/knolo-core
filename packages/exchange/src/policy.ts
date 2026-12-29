import { types as nodeUtilTypes } from 'node:util';
import type { KnowledgeExchangeOfferV1 } from '@knolo/core';
import {
  MAX_POLICY_ARRAY_LENGTH,
  MAX_POLICY_STRING_LENGTH,
  type ExchangeReceivePolicy,
} from './config.js';

const hasOwn = Object.prototype.hasOwnProperty;
const objectCreate = Object.create;
const getPrototypeOf = Object.getPrototypeOf;
const stringTrim = String.prototype.trim;
const arrayIsArray = Array.isArray;
const reflectApply = Reflect.apply;
const reflectOwnKeys = Reflect.ownKeys;
const getOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
const defineProperty = Object.defineProperty;
const isSafeInteger = Number.isSafeInteger;
const objectIs = Object.is;
const numberFn = Number;
const stringFn = String;

const isDate = nodeUtilTypes.isDate;
const isMap = nodeUtilTypes.isMap;
const isSet = nodeUtilTypes.isSet;
const isRegExp = nodeUtilTypes.isRegExp;
const isArrayBufferView = nodeUtilTypes.isArrayBufferView;
const isAnyArrayBuffer = nodeUtilTypes.isAnyArrayBuffer;
const isPromise = nodeUtilTypes.isPromise;
const isNativeError = nodeUtilTypes.isNativeError;
const isBoxedPrimitive = nodeUtilTypes.isBoxedPrimitive;
const isWeakMap = nodeUtilTypes.isWeakMap;
const isWeakSet = nodeUtilTypes.isWeakSet;
const isMapIterator = nodeUtilTypes.isMapIterator;
const isSetIterator = nodeUtilTypes.isSetIterator;
const isGeneratorObject = nodeUtilTypes.isGeneratorObject;
const isArgumentsObject = nodeUtilTypes.isArgumentsObject;

const DENIED = { ok: false, code: 'policy-denied' } as const;

type OwnDataRead = { ok: true; value: unknown } | { ok: false };

type CapturedStringArray = {
  source: object;
  length: number;
  descriptors: Record<number, PropertyDescriptor | undefined>;
};

function isRejectedBuiltin(value: object): boolean {
  return (
    isDate(value) ||
    isMap(value) ||
    isSet(value) ||
    isRegExp(value) ||
    isArrayBufferView(value) ||
    isAnyArrayBuffer(value) ||
    isPromise(value) ||
    isNativeError(value) ||
    isBoxedPrimitive(value) ||
    isWeakMap(value) ||
    isWeakSet(value) ||
    isMapIterator(value) ||
    isSetIterator(value) ||
    isGeneratorObject(value) ||
    isArgumentsObject(value)
  );
}

function isValidRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  try {
    if (arrayIsArray(value) || isRejectedBuiltin(value)) {
      return false;
    }
    // Verify prototype inspection does not throw (e.g., revoked or throwing Proxy).
    getPrototypeOf(value);
    return true;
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
    return { ok: true, value: undefined };
  }
  if (
    !reflectApply(hasOwn, desc, ['enumerable']) ||
    desc.enumerable !== true ||
    reflectApply(hasOwn, desc, ['get']) ||
    reflectApply(hasOwn, desc, ['set']) ||
    !reflectApply(hasOwn, desc, ['value'])
  ) {
    return { ok: false };
  }
  return { ok: true, value: desc.value };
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

function readOwnArrayLength(value: object): number | null {
  const lengthDesc = getOwnPropertyDescriptor(value, 'length');
  if (
    lengthDesc === undefined ||
    reflectApply(hasOwn, lengthDesc, ['get']) ||
    reflectApply(hasOwn, lengthDesc, ['set']) ||
    !reflectApply(hasOwn, lengthDesc, ['value'])
  ) {
    return null;
  }
  const length: unknown = lengthDesc.value;
  if (
    typeof length !== 'number' ||
    !isSafeInteger(length) ||
    objectIs(length, -0) ||
    length < 0 ||
    length > MAX_POLICY_ARRAY_LENGTH
  ) {
    return null;
  }
  return length;
}

function captureStringArrayDescriptors(
  value: unknown
): CapturedStringArray | null {
  try {
    if (!arrayIsArray(value)) {
      return null;
    }
    const length = readOwnArrayLength(value);
    if (length === null) {
      return null;
    }
    const ownKeys = reflectOwnKeys(value);
    if (ownKeys.length !== length + 1) {
      return null;
    }

    const descriptors = objectCreate(null) as Record<
      number,
      PropertyDescriptor | undefined
    >;
    let seenLength = false;
    let descriptorCount = 0;
    for (let i = 0; i < ownKeys.length; i += 1) {
      const key = ownKeys[i];
      if (typeof key !== 'string') {
        return null;
      }
      if (key === 'length') {
        if (seenLength) {
          return null;
        }
        seenLength = true;
        continue;
      }
      const index = numberFn(key);
      if (
        !isSafeInteger(index) ||
        objectIs(index, -0) ||
        index < 0 ||
        index >= length ||
        stringFn(index) !== key
      ) {
        return null;
      }
      if (descriptors[index] !== undefined) {
        return null;
      }
      const desc = getOwnPropertyDescriptor(value, key);
      if (
        desc === undefined ||
        !reflectApply(hasOwn, desc, ['enumerable']) ||
        desc.enumerable !== true
      ) {
        return null;
      }
      descriptors[index] = desc;
      descriptorCount += 1;
    }
    if (!seenLength || descriptorCount !== length) {
      return null;
    }
    return { source: value, length, descriptors };
  } catch {
    return null;
  }
}

function materializeStringArray(
  captured: CapturedStringArray
): string[] | null {
  try {
    const { source, length, descriptors } = captured;
    const out: string[] = [];
    for (let index = 0; index < length; index += 1) {
      const desc = descriptors[index];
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
        item = reflectApply(desc.get, source, []);
      } else if (reflectApply(hasOwn, desc, ['value'])) {
        item = desc.value;
      } else {
        return null;
      }
      if (!isNonEmptyString(item)) {
        return null;
      }
      const outDesc = objectCreate(null) as PropertyDescriptor;
      outDesc.value = item;
      outDesc.writable = true;
      outDesc.enumerable = true;
      outDesc.configurable = true;
      defineProperty(out, index, outDesc);
    }
    if (readOwnArrayLength(source) !== length) {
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
  if (!isValidRecord(policy) || !isValidRecord(offer)) {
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

  // Pass 1: capture all three array descriptor sets before invoking any array getter.
  const sendersCaptured = captureStringArrayDescriptors(sendersField.value);
  const kindsCaptured = captureStringArrayDescriptors(kindsField.value);
  const namespacesCaptured = captureStringArrayDescriptors(
    namespacesField.value
  );
  if (!sendersCaptured || !kindsCaptured || !namespacesCaptured) {
    return { ...DENIED };
  }

  // Pass 2: materialize values from the pre-captured descriptors.
  const senders = materializeStringArray(sendersCaptured);
  const kinds = materializeStringArray(kindsCaptured);
  const namespaces = materializeStringArray(namespacesCaptured);
  const maxBytes = maxBytesField.value;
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
    (!isNonEmptyString(namespace) || !includesExact(namespaces, namespace))
  ) {
    return { ...DENIED };
  }
  return { ok: true, rule: 'receive' };
}
