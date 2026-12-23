import { types as utilTypes } from 'node:util';

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = typeof Error.isError === 'function' ? Error.isError : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const WEAK_PROBE = {};
const NOOP = () => {};

const BUILTIN_PROTOTYPES = new Set([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  BigInt.prototype,
  Symbol.prototype,
  ...(typeof SharedArrayBuffer === 'function' ? [SharedArrayBuffer.prototype] : []),
  ...(typeof WeakRef === 'function' ? [WeakRef.prototype] : []),
  ...(typeof FinalizationRegistry === 'function' ? [FinalizationRegistry.prototype] : []),
]);

const BUILTIN_BRAND_CALLS = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  ...(WEAK_REF_DEREF ? [[WEAK_REF_DEREF, []]] : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER ? [[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] : []),
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function hasBuiltinBrand(value) {
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [REGEXP_SOURCE, ARRAY_BUFFER_BYTE_LENGTH, SHARED_ARRAY_BUFFER_BYTE_LENGTH]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    if (REFLECT_APPLY(SET_HAS, BUILTIN_PROTOTYPES, [value])) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (utilTypes.isNativeError(value) || ERROR_IS_ERROR?.(value) || value instanceof Error) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function own(record, key) {
  if (!isRecord(record)) return undefined;
  try {
    return REFLECT_APPLY(OBJ_HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

export class RegistryError extends Error {
  constructor(message, options = {}) {
    const status = own(options, 'status');
    const code = own(options, 'code');
    const url = own(options, 'url');
    const body = own(options, 'body');
    const cause = own(options, 'cause');
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'RegistryError';
    this.status = status;
    this.code = code;
    this.url = url;
    this.body = body;
  }
}

export class RegistryNetworkError extends Error {
  constructor(message, options = {}) {
    const url = own(options, 'url');
    const cause = own(options, 'cause');
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'RegistryNetworkError';
    this.url = url;
  }
}

function bodyErrorMessage(body) {
  const error = own(body, 'error');
  if (typeof error === 'string' && error.trim()) return error.trim();
  const nested = own(error, 'message');
  if (typeof nested === 'string' && nested.trim()) return nested.trim();
  return undefined;
}

export function registryErrorMessage(details = {}) {
  const status = own(details, 'status');
  const code = own(details, 'code');
  const body = own(details, 'body');
  const url = own(details, 'url');
  if (status === 401 || code === 'unauthenticated') {
    return 'Hub authentication failed. Use Authorization: Bearer kno_…; a revoked token can also return 401. GitHub sign-in is only required to mint tokens.';
  }
  const serverMessage = bodyErrorMessage(body);
  if (serverMessage) return serverMessage;
  if (status === 404 || code === 'not_found') return 'Registry resource not found.';
  if (status === 410 || code === 'yanked') return 'Registry version is yanked.';
  if (status === 413 || code === 'too_large') return 'Registry artifact is too large.';
  if (status === 503 || code === 'unconfigured') return 'Registry is not configured.';
  const statusText =
    typeof status === 'number' && Number.isInteger(status) && status > 0
      ? ` with HTTP ${status}`
      : '';
  const urlText = typeof url === 'string' && url.trim() ? `: ${url.trim()}` : '.';
  return `Registry request failed${statusText}${urlText}`;
}
