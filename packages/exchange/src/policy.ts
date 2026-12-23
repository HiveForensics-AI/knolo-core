import type { KnowledgeExchangeOfferV1 } from '@knolo/core';
import type { ExchangeReceivePolicy } from './config.js';

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

const SLOT_PROBES: ReadonlyArray<(value: object) => unknown> = [
  ...(REGEXP_SOURCE_GET ? [(v: object) => REGEXP_SOURCE_GET.call(v)] : []),
  ...(MAP_SIZE_GET ? [(v: object) => MAP_SIZE_GET.call(v)] : []),
  ...(SET_SIZE_GET ? [(v: object) => SET_SIZE_GET.call(v)] : []),
  ...(ARRAY_BUFFER_BYTE_LENGTH_GET
    ? [(v: object) => ARRAY_BUFFER_BYTE_LENGTH_GET.call(v)]
    : []),
  ...(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET
    ? [(v: object) => SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(v)]
    : []),
  (v) => DATE_VALUE_OF.call(v),
  (v) => WEAK_MAP_HAS.call(v, v),
  (v) => WEAK_SET_HAS.call(v, v),
  (v) => PROMISE_THEN.call(v, NOOP, NOOP),
  (v) => BOOLEAN_VALUE_OF.call(v),
  (v) => NUMBER_VALUE_OF.call(v),
  (v) => STRING_VALUE_OF.call(v),
  (v) => SYMBOL_VALUE_OF.call(v),
  ...(BIGINT_VALUE_OF ? [(v: object) => BIGINT_VALUE_OF.call(v)] : []),
  ...(WEAK_REF_DEREF ? [(v: object) => WEAK_REF_DEREF.call(v)] : []),
];

function isErrorInstance(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  try {
    if (OBJECT_TO_STRING.call(value) === '[object Error]') {
      return true;
    }
  } catch {
    return true;
  }
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) {
    try {
      return structuredClone(value) instanceof Error;
    } catch {
      return false;
    }
  }
  return false;
}

function hasExoticBrand(value: object): boolean {
  if (
    Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag) ||
    Symbol.toStringTag in value
  ) {
    return true;
  }
  if (isErrorInstance(value)) {
    return true;
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const probe of SLOT_PROBES) {
    try {
      probe(value);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      return false;
    }
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function snapshotNonEmptyStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const length = value.length;
  const out = new Array<string>(length);
  for (let index = 0; index < length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, index)) {
      return null;
    }
    const item: unknown = value[index];
    if (!isNonEmptyString(item)) {
      return null;
    }
    out[index] = item;
  }
  if (value.length !== length) {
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
}
