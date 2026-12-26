const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const STATE_ROOT_PATTERN = /^sha256-[0-9a-f]{64}$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function own(record, key) {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

const MAX_IDENTIFIER_LENGTH = 256;

function isCleanIdentifier(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_IDENTIFIER_LENGTH &&
    value.trim() === value &&
    !/\s/.test(value) &&
    !value.includes('..') &&
    !value.includes('\\') &&
    !value.startsWith('/') &&
    !value.endsWith('/') &&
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
  if (
    !isCleanIdentifier(version) ||
    version.includes('/') ||
    version.endsWith('.')
  ) {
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
  if (url.length > 0) {
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new Error('Registry manifest url must be a valid HTTP(S) URL.');
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('Registry manifest url must use http or https.');
    }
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
