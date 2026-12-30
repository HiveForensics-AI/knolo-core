import { types as NODE_UTIL_TYPES } from 'node:util';
import type { KnowledgeExchangeOfferV1 } from '@knolo/core';
import type { ExchangeReceivePolicy } from './config.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};
const WELL_KNOWN_SYMBOLS = new Set<symbol>(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((val): val is symbol => typeof val === 'symbol')
);

const DOM_EXCEPTION_GETTER: ((this: unknown) => unknown) | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  const plainEmpty = {};
  const plainWithFields = { name: 'x', message: 'y', code: 1 };
  let strippedNull: object;
  let strippedObjProto: object;
  try {
    strippedNull = Object.setPrototypeOf(new DOMException(''), null);
    strippedObjProto = Object.setPrototypeOf(
      new DOMException(''),
      Object.prototype
    );
  } catch {
    return undefined;
  }
  for (const prop of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    let throwsPlainEmpty = false;
    try {
      REFLECT_APPLY(getter, plainEmpty, []);
    } catch {
      throwsPlainEmpty = true;
    }
    if (!throwsPlainEmpty) continue;
    let throwsPlainFields = false;
    try {
      REFLECT_APPLY(getter, plainWithFields, []);
    } catch {
      throwsPlainFields = true;
    }
    if (!throwsPlainFields) continue;
    try {
      REFLECT_APPLY(getter, strippedNull, []);
      REFLECT_APPLY(getter, strippedObjProto, []);
      return getter;
    } catch {
      // try next getter
    }
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    const sample = new DOMException('');
    const plain = {};
    return Object.getOwnPropertySymbols(sample).filter(
      (sym) =>
        !WELL_KNOWN_SYMBOLS.has(sym) && !REFLECT_APPLY(HAS_OWN, plain, [sym])
    );
  } catch {
    return [];
  }
})();

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: object }).prototype;
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URL_SEARCH_PARAMS_HAS, ['']],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
  [DOM_EXCEPTION_GETTER, []],
];

const SYMBOL_WEB_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: any[]) => unknown) | undefined, readonly unknown[]]
> = [
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [protoGetter('ReadableStream', 'locked'), []],
];

function hasBuiltinBrand(value: object): boolean {
  try {
    if (
      NODE_UTIL_TYPES.isNativeError(value) ||
      NODE_UTIL_TYPES.isPromise(value) ||
      NODE_UTIL_TYPES.isDate(value) ||
      NODE_UTIL_TYPES.isRegExp(value) ||
      NODE_UTIL_TYPES.isMap(value) ||
      NODE_UTIL_TYPES.isSet(value) ||
      NODE_UTIL_TYPES.isWeakMap(value) ||
      NODE_UTIL_TYPES.isWeakSet(value) ||
      NODE_UTIL_TYPES.isMapIterator(value) ||
      NODE_UTIL_TYPES.isSetIterator(value) ||
      NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
      NODE_UTIL_TYPES.isArrayBufferView(value) ||
      NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
      NODE_UTIL_TYPES.isArgumentsObject(value) ||
      NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
      NODE_UTIL_TYPES.isGeneratorObject(value) ||
      NODE_UTIL_TYPES.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  let hasOwnSymbols = false;
  try {
    hasOwnSymbols = Object.getOwnPropertySymbols(value).length > 0;
  } catch {
    return true;
  }
  if (hasOwnSymbols) {
    for (const [probe, args] of SYMBOL_WEB_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args as unknown[]);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
        if (REFLECT_APPLY(HAS_OWN, value, [sym])) return true;
      }
    } catch {
      return true;
    }
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

const CONTROL_CHAR = /[\u0000-\u001F\u007F-\u009F]/;
const MAX_POLICY_LIST_LENGTH = 100_000;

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
    if (!ARRAY_IS_ARRAY(value)) {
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
    length < 0 ||
    length > MAX_POLICY_LIST_LENGTH
  ) {
    return null;
  }
  if (length > 0) {
    try {
      if (
        !REFLECT_APPLY(HAS_OWN, value, [0]) ||
        !REFLECT_APPLY(HAS_OWN, value, [length - 1])
      ) {
        return null;
      }
    } catch {
      return null;
    }
  }
  const out: string[] = [];
  for (let index = 0; index < length; index += 1) {
    let item: unknown;
    try {
      if (!Object.is(value.length, length)) {
        return null;
      }
      if (!REFLECT_APPLY(HAS_OWN, value, [index])) {
        return null;
      }
      item = value[index];
      if (!Object.is(value.length, length)) {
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
    if (!Object.is(value.length, length)) {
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
      Object.is(maxBytes, -0) ||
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
