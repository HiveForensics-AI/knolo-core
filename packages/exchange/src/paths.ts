import { homedir } from 'node:os';
import * as path from 'node:path';

const SHA256 = /^[0-9a-f]{64}$/;
const OFFER_ID = /^sha256-[0-9a-f]{64}$/;
const PRE_TRIM_CTRL = /[\u0000-\u0008\u000A-\u001F\u007F]/;
const POST_TRIM_CTRL = /[\u0000-\u001F\u007F]/;
const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK_GETTER = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE_GETTER, value) ||
    hasIntrinsicSlot(MAP_SIZE_GETTER, value) ||
    hasIntrinsicSlot(SET_SIZE_GETTER, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK_GETTER, value)
  );
}

function isEnvRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (isExoticBuiltinObject(value)) return false;
  if (Object.prototype.toString.call(value) !== '[object Object]') return false;
  return true;
}

function requireBaseDir(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    PRE_TRIM_CTRL.test(value) ||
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
  const configured = Object.prototype.hasOwnProperty.call(env, 'KNOLO_HOME')
    ? env.KNOLO_HOME
    : undefined;
  if (configured !== undefined) {
    if (
      typeof configured !== 'string' ||
      PRE_TRIM_CTRL.test(configured) ||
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
