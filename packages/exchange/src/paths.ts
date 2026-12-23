import { homedir } from 'node:os';
import * as path from 'node:path';

const SHA256 = /^[0-9a-f]{64}$/;
const OFFER_ID = /^sha256-[0-9a-f]{64}$/;
const PRE_TRIM_CTRL = /[\u0000-\u0008\u000A-\u001F\u007F-\u009F]/;
const POST_TRIM_CTRL = /[\u0000-\u001F\u007F-\u009F]/;
const BIDI_OR_FORMAT = /\p{Cf}/u;
const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  try { REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakMap */ }
  try { REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]); return true; } catch { /* not WeakSet */ }
  try { REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]); return true; } catch { /* not Promise */ }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true;
    } catch { /* not TypedArray */ }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  if (WEAK_REF_DEREF) {
    try { REFLECT_APPLY(WEAK_REF_DEREF, value, []); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try { REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]); return true; } catch { /* not FinalizationRegistry */ }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try { REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed primitive */ }
  }
  return false;
}

function isEnvRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function requireBaseDir(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    PRE_TRIM_CTRL.test(value) ||
    BIDI_OR_FORMAT.test(value) ||
    LONE_SURROGATE.test(value)
  ) {
    throw new Error(`Malformed V5 exchange ${label}.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || POST_TRIM_CTRL.test(trimmed)) {
    throw new Error(`Malformed V5 exchange ${label}.`);
  }
  // Return the trimmed directory: padding was already rejected as blank
  // when it leaves nothing, and a padded valid directory must not turn
  // into a space-prefixed relative path (the same class knoloHome fixes
  // for KNOLO_HOME by resolving the trimmed value).
  return trimmed;
}

export function knoloHome(
  env: NodeJS.ProcessEnv = process.env,
  home = homedir()
): string {
  if (!isEnvRecord(env)) {
    throw new Error('Malformed V5 exchange env.');
  }
  const configured = REFLECT_APPLY(HAS_OWN, env, ['KNOLO_HOME'])
    ? env.KNOLO_HOME
    : undefined;
  if (configured !== undefined) {
    if (
      typeof configured !== 'string' ||
      PRE_TRIM_CTRL.test(configured) ||
      BIDI_OR_FORMAT.test(configured) ||
      LONE_SURROGATE.test(configured)
    ) {
      throw new Error('Malformed V5 exchange KNOLO_HOME.');
    }
    const trimmed = configured.trim();
    if (trimmed.length > 0) {
      if (POST_TRIM_CTRL.test(trimmed)) {
        throw new Error('Malformed V5 exchange KNOLO_HOME.');
      }
      return path.resolve(trimmed);
    }
  }
  return path.join(requireBaseDir(home, 'home directory'), '.knolo');
}

/** Same layout as the CLI cache. This module never writes knolo.lock.json. */
export function contentCachePath(home: string, sha256: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof sha256 !== 'string' || !SHA256.test(sha256)) {
    throw new Error('Malformed V5 exchange sha256.');
  }
  return path.join(validHome, 'cache', 'sha256', `${sha256}.knolo`);
}

export function receiptPath(home: string, receiptId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof receiptId !== 'string' || !OFFER_ID.test(receiptId)) {
    throw new Error('Malformed V5 exchange receipt id.');
  }
  return path.join(validHome, 'exchange', 'receipts', `${receiptId}.cbor`);
}

export function partialPath(home: string, offerId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof offerId !== 'string' || !OFFER_ID.test(offerId)) {
    throw new Error('Malformed V5 exchange offer id.');
  }
  return path.join(validHome, 'exchange', 'partial', `${offerId}.part`);
}

export function offerClaimPath(home: string, offerId: string): string {
  const validHome = requireBaseDir(home, 'home directory');
  if (typeof offerId !== 'string' || !OFFER_ID.test(offerId)) {
    throw new Error('Malformed V5 exchange offer id.');
  }
  return path.join(validHome, 'exchange', 'claims', offerId);
}

export function endpointPath(store: string): string {
  return path.join(requireBaseDir(store, 'store directory'), 'endpoint.json');
}
