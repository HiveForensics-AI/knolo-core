const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const STATE_ROOT_PATTERN = /^sha256-[0-9a-f]{64}$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;

function hasIntrinsicSlot(fn, value, ...args) {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value) {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  );
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (isExoticBuiltinObject(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function own(record, key) {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function isCleanIdentifier(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.trim() === value &&
    !CONTROL_CHAR_PATTERN.test(value) &&
    !RESERVED_KEYS.has(value)
  );
}

export function validatePackManifest(value, options = {}) {
  if (!isPlainRecord(value) || Object.hasOwn(value, '__proto__')) {
    throw new Error('Registry returned an invalid pack manifest.');
  }
  if (options !== undefined && options !== null && !isPlainRecord(options)) {
    throw new Error(
      'Registry manifest validation options must be a plain object.'
    );
  }
  const opts = options ?? {};
  if (Object.hasOwn(opts, '__proto__')) {
    throw new Error(
      'Registry manifest validation options must not contain __proto__.'
    );
  }
  const expectedName = own(opts, 'expectedName');
  const requestedVersion = own(opts, 'requestedVersion');
  if (expectedName !== undefined && typeof expectedName !== 'string') {
    throw new Error(
      'Registry manifest expectedName must be a string when present.'
    );
  }
  if (requestedVersion !== undefined && typeof requestedVersion !== 'string') {
    throw new Error(
      'Registry manifest requestedVersion must be a string when present.'
    );
  }

  const name = own(value, 'name');
  if (typeof name !== 'string' || !name) {
    throw new Error('Registry manifest is missing name.');
  }
  if (!isCleanIdentifier(name)) {
    throw new Error('Registry manifest name is invalid.');
  }
  if (expectedName !== undefined && name !== expectedName) {
    throw new Error(
      `Registry manifest name mismatch: expected ${expectedName}, got ${name}.`
    );
  }

  const version = own(value, 'version');
  if (typeof version !== 'string' || !version) {
    throw new Error('Registry manifest is missing version.');
  }
  if (!isCleanIdentifier(version)) {
    throw new Error('Registry manifest version is invalid.');
  }
  if (
    requestedVersion !== undefined &&
    requestedVersion !== 'latest' &&
    version !== requestedVersion
  ) {
    throw new Error(
      `Registry manifest version mismatch: expected ${requestedVersion}, got ${version}.`
    );
  }

  const sha256 = own(value, 'sha256');
  if (typeof sha256 !== 'string' || !SHA256_PATTERN.test(sha256)) {
    throw new Error(
      'Registry manifest sha256 must be 64 lowercase hexadecimal characters.'
    );
  }

  const url = own(value, 'url');
  if (typeof url !== 'string') {
    throw new Error('Registry manifest is missing url.');
  }
  if (CONTROL_CHAR_PATTERN.test(url)) {
    throw new Error('Registry manifest url contains control characters.');
  }

  const sizeBytes = own(value, 'sizeBytes');
  if (
    typeof sizeBytes !== 'number' ||
    !Number.isSafeInteger(sizeBytes) ||
    sizeBytes < 0 ||
    Object.is(sizeBytes, -0)
  ) {
    throw new Error(
      'Registry manifest sizeBytes must be a non-negative integer.'
    );
  }

  const stateRoot = own(value, 'stateRoot');
  if (stateRoot !== undefined && typeof stateRoot !== 'string') {
    throw new Error(
      'Registry manifest stateRoot must be a string when present.'
    );
  }

  const format = own(value, 'format');
  if (format !== undefined && !['V4', 'V5'].includes(format)) {
    throw new Error('Registry manifest format must be V4 or V5 when present.');
  }
  if (format === 'V5' && (!stateRoot || typeof stateRoot !== 'string')) {
    throw new Error(
      'Registry manifest stateRoot is required for V5 manifests.'
    );
  }
  if (stateRoot !== undefined && !STATE_ROOT_PATTERN.test(stateRoot)) {
    throw new Error(
      'Registry manifest stateRoot must be a sha256 digest when present.'
    );
  }

  const license = own(value, 'license');
  if (license !== undefined && typeof license !== 'string') {
    throw new Error('Registry manifest license must be a string when present.');
  }
  if (license !== undefined && CONTROL_CHAR_PATTERN.test(license)) {
    throw new Error('Registry manifest license contains control characters.');
  }

  const yanked = own(value, 'yanked');
  if (yanked !== undefined && typeof yanked !== 'boolean') {
    throw new Error('Registry manifest yanked must be a boolean when present.');
  }

  return {
    name,
    version,
    sha256,
    ...(stateRoot !== undefined ? { stateRoot } : {}),
    url,
    ...(license !== undefined ? { license } : {}),
    sizeBytes,
    yanked: yanked === true,
    ...(format !== undefined ? { format } : {}),
  };
}
