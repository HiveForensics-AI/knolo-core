import type { KnowledgeExchangeOfferV1 } from '@knolo/core';
import type { ExchangeReceivePolicy } from './config.js';

const DENIED: { ok: false; code: 'policy-denied' } = {
  ok: false,
  code: 'policy-denied',
};
const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(Map.prototype, 'size')!
  .get!;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(Set.prototype, 'size')!
  .get!;
const WEAKMAP_HAS = WeakMap.prototype.has;
const WEAKSET_HAS = WeakSet.prototype.has;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = (): void => {};
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)!.get!;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)!.get!;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)!.get!;
const ERROR_STACK_GET = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const IS_ERROR =
  typeof (Error as unknown as { isError?: (v: unknown) => boolean }).isError ===
  'function'
    ? (Error as unknown as { isError: (v: unknown) => boolean }).isError
    : null;

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
  } catch {
    return true;
  }
  if (IS_ERROR) {
    try {
      if (IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {}
  try {
    MAP_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    SET_SIZE_GET.call(value);
    return true;
  } catch {}
  try {
    WEAKMAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAKSET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAKREF_DEREF) {
    try {
      WEAKREF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, FINALIZATION_SENTINEL);
      return true;
    } catch {}
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    DATA_VIEW_BYTE_LENGTH.call(value);
    return true;
  } catch {}
  try {
    if (TYPED_ARRAY_TO_STRING_TAG.call(value) !== undefined) return true;
  } catch {}
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  if (ERROR_STACK_GET) {
    try {
      if (typeof ERROR_STACK_GET.call(value) === 'string') return true;
    } catch {}
  }
  try {
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    let proto: unknown = Object.getPrototypeOf(value);
    while (proto !== null && proto !== Object.prototype) {
      if (HAS_OWN(proto, Symbol.toStringTag)) return false;
      proto = Object.getPrototypeOf(proto);
    }
  } catch {
    return false;
  }
  return !hasBuiltinBrand(value);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN(record, key) ? record[key] : undefined;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function snapshotNonEmptyStringSet(value: unknown): Set<string> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const length = value.length;
  if (!Number.isSafeInteger(length) || length < 0) {
    return null;
  }
  const out = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    if (!HAS_OWN(value, index)) {
      return null;
    }
    const item: unknown = value[index];
    if (!isNonEmptyString(item)) {
      return null;
    }
    out.add(item);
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
  try {
    if (!isRecord(policy) || !isRecord(offer)) {
      return { ...DENIED };
    }
    const senders = snapshotNonEmptyStringSet(ownProperty(policy, 'senders'));
    const kinds = snapshotNonEmptyStringSet(ownProperty(policy, 'kinds'));
    const maxBytes = ownProperty(policy, 'maxBytes');
    const namespaces = snapshotNonEmptyStringSet(
      ownProperty(policy, 'namespaces')
    );
    const sender = ownProperty(offer, 'sender');
    const artifactKind = ownProperty(offer, 'artifactKind');
    const sizeBytes = ownProperty(offer, 'sizeBytes');
    const namespace = ownProperty(offer, 'namespace');

    if (!senders || !kinds || !namespaces) {
      return { ...DENIED };
    }
    if (!isNonEmptyString(sender) || !senders.has(sender)) {
      return { ...DENIED };
    }
    if (!isNonEmptyString(artifactKind) || !kinds.has(artifactKind)) {
      return { ...DENIED };
    }
    if (
      typeof sizeBytes !== 'number' ||
      !Number.isSafeInteger(sizeBytes) ||
      Object.is(sizeBytes, -0) ||
      sizeBytes < 0 ||
      typeof maxBytes !== 'number' ||
      !Number.isSafeInteger(maxBytes) ||
      Object.is(maxBytes, -0) ||
      maxBytes < 1 ||
      sizeBytes > maxBytes
    ) {
      return { ...DENIED };
    }
    if (namespace !== undefined && !isNonEmptyString(namespace)) {
      return { ...DENIED };
    }
    if (
      namespaces.size > 0 &&
      (namespace === undefined || !namespaces.has(namespace))
    ) {
      return { ...DENIED };
    }
    return { ok: true, rule: 'receive' };
  } catch {
    return { ...DENIED };
  }
}
