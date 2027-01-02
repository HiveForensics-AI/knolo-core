import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { types as UTIL_TYPES } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeImageV5,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
  knowledgeObjectIdV1,
  verifyKnowledgeCapsuleV1,
} from '../../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const ARRAY_IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const DUMMY_TOKEN = {};
const MAX_JSON_DEPTH = 64;
const MAX_ARRAY_LEN = 10_000;
const MAX_OBJECT_KEYS = 10_000;

function getterOf(ctor, prop) {
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

function symbolGettersOf(ctor) {
  if (typeof ctor !== 'function' || !ctor.prototype) return [];
  return OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)
    .map((sym) => Object.getOwnPropertyDescriptor(ctor.prototype, sym)?.get)
    .filter((fn) => typeof fn === 'function');
}

const ZERO_ARG_BRAND_PROBES = [
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined,
  getterOf(typeof URL === 'function' ? URL : undefined, 'href'),
  getterOf(
    typeof AbortSignal === 'function' ? AbortSignal : undefined,
    'aborted'
  ),
  getterOf(
    typeof AbortController === 'function' ? AbortController : undefined,
    'signal'
  ),
  getterOf(typeof Blob === 'function' ? Blob : undefined, 'size'),
  getterOf(typeof Request === 'function' ? Request : undefined, 'url'),
  getterOf(typeof Response === 'function' ? Response : undefined, 'status'),
  getterOf(
    typeof TextEncoder === 'function' ? TextEncoder : undefined,
    'encoding'
  ),
  getterOf(
    typeof TextDecoder === 'function' ? TextDecoder : undefined,
    'encoding'
  ),
  getterOf(
    typeof DOMException === 'function' ? DOMException : undefined,
    'name'
  ),
  getterOf(
    typeof ReadableStream === 'function' ? ReadableStream : undefined,
    'locked'
  ),
  getterOf(
    typeof WritableStream === 'function' ? WritableStream : undefined,
    'locked'
  ),
  getterOf(
    typeof TransformStream === 'function' ? TransformStream : undefined,
    'readable'
  ),
  getterOf(typeof Event === 'function' ? Event : undefined, 'type'),
  getterOf(
    typeof MessageChannel === 'function' ? MessageChannel : undefined,
    'port1'
  ),
  getterOf(
    typeof BroadcastChannel === 'function' ? BroadcastChannel : undefined,
    'name'
  ),
  ...symbolGettersOf(typeof Headers === 'function' ? Headers : undefined),
  OBJ_GET_PROTO([][Symbol.iterator]())?.next,
  OBJ_GET_PROTO(''[Symbol.iterator]())?.next,
  OBJ_GET_PROTO(''.matchAll(/a/g))?.next,
  typeof Intl?.Collator === 'function'
    ? Intl.Collator.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DateTimeFormat === 'function'
    ? Intl.DateTimeFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DisplayNames === 'function'
    ? Intl.DisplayNames.prototype.resolvedOptions
    : undefined,
  typeof Intl?.DurationFormat === 'function'
    ? Intl.DurationFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.ListFormat === 'function'
    ? Intl.ListFormat.prototype.resolvedOptions
    : undefined,
  getterOf(
    typeof Intl?.Locale === 'function' ? Intl.Locale : undefined,
    'baseName'
  ),
  typeof Intl?.NumberFormat === 'function'
    ? Intl.NumberFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.PluralRules === 'function'
    ? Intl.PluralRules.prototype.resolvedOptions
    : undefined,
  typeof Intl?.RelativeTimeFormat === 'function'
    ? Intl.RelativeTimeFormat.prototype.resolvedOptions
    : undefined,
  typeof Intl?.Segmenter === 'function'
    ? Intl.Segmenter.prototype.resolvedOptions
    : undefined,
].filter((fn) => typeof fn === 'function');

const FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_SP_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const HEADERS_HAS =
  typeof Headers === 'function' ? Headers.prototype.has : undefined;
const FORMDATA_HAS =
  typeof FormData === 'function' ? FormData.prototype.has : undefined;

function hasExoticBrand(value) {
  try {
    if (
      UTIL_TYPES.isNativeError(value) ||
      UTIL_TYPES.isDate(value) ||
      UTIL_TYPES.isRegExp(value) ||
      UTIL_TYPES.isMap(value) ||
      UTIL_TYPES.isSet(value) ||
      UTIL_TYPES.isWeakMap(value) ||
      UTIL_TYPES.isWeakSet(value) ||
      UTIL_TYPES.isPromise(value) ||
      UTIL_TYPES.isAnyArrayBuffer(value) ||
      UTIL_TYPES.isArrayBufferView(value) ||
      UTIL_TYPES.isBoxedPrimitive(value) ||
      UTIL_TYPES.isArgumentsObject(value) ||
      UTIL_TYPES.isGeneratorObject(value) ||
      UTIL_TYPES.isAsyncFunction(value) ||
      UTIL_TYPES.isMapIterator(value) ||
      UTIL_TYPES.isSetIterator(value) ||
      UTIL_TYPES.isModuleNamespaceObject(value) ||
      UTIL_TYPES.isExternal(value) ||
      (typeof UTIL_TYPES.isCryptoKey === 'function' &&
        UTIL_TYPES.isCryptoKey(value)) ||
      (typeof UTIL_TYPES.isKeyObject === 'function' &&
        UTIL_TYPES.isKeyObject(value))
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (let i = 0; i < ZERO_ARG_BRAND_PROBES.length; i += 1) {
    try {
      REFLECT_APPLY(ZERO_ARG_BRAND_PROBES[i], value, []);
      return true;
    } catch {}
  }
  if (FINAL_REG_UNREG !== undefined) {
    try {
      REFLECT_APPLY(FINAL_REG_UNREG, value, [DUMMY_TOKEN]);
      return true;
    } catch {}
  }
  if (URL_SP_HAS !== undefined) {
    try {
      REFLECT_APPLY(URL_SP_HAS, value, ['a']);
      return true;
    } catch {}
  }
  if (HEADERS_HAS !== undefined) {
    try {
      REFLECT_APPLY(HEADERS_HAS, value, ['a']);
      return true;
    } catch {}
  }
  if (FORMDATA_HAS !== undefined) {
    try {
      REFLECT_APPLY(FORMDATA_HAS, value, ['a']);
      return true;
    } catch {}
  }
  try {
    if (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function safeHasOwn(obj, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]);
  } catch {
    throw new TypeError('failed to inspect object property');
  }
}

function readOwnProp(obj, key) {
  if (!safeHasOwn(obj, key)) return undefined;
  try {
    return obj[key];
  } catch {
    throw new TypeError(`failed to read property ${String(key)}`);
  }
}

function snapshotDenseArray(value, label, maxLen = MAX_ARRAY_LEN) {
  let isArr = false;
  let len;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) len = value.length;
  } catch {
    throw new TypeError(`${label} must be an array`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > maxLen
  ) {
    throw new Error(`${label} length is invalid or exceeds bound`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    if (!safeHasOwn(value, i)) {
      throw new Error(`${label} must not be sparse at index ${i}`);
    }
    try {
      out.push(value[i]);
    } catch {
      throw new TypeError(`${label}[${i}] threw during read`);
    }
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} length read failed`);
  }
  if (!Object.is(endLen, len)) {
    throw new Error(`${label} length mutated during read`);
  }
  return out;
}

function snapshotJsonTree(value, seen = new Set(), depth = 0) {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('expected JSON exceeds maximum nesting depth');
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new TypeError('expected JSON numbers must be finite and not -0');
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new TypeError('expected JSON contains unsupported value type');
  }
  if (seen.has(value)) {
    throw new Error('circular reference in expected JSON');
  }
  seen.add(value);
  try {
    let isArr = false;
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new TypeError('expected JSON contains invalid object');
    }
    if (isArr) {
      const items = snapshotDenseArray(value, 'expected JSON array');
      const snappedArr = [];
      for (let i = 0; i < items.length; i += 1) {
        snappedArr.push(snapshotJsonTree(items[i], seen, depth + 1));
      }
      return snappedArr;
    }
    if (!isPlainRecord(value)) {
      throw new TypeError('expected JSON objects must be plain records');
    }
    if (safeHasOwn(value, '__proto__')) {
      throw new Error('expected JSON must not contain own __proto__ key');
    }
    let keys;
    try {
      keys = OBJ_KEYS(value);
    } catch {
      throw new TypeError('failed to enumerate expected JSON object keys');
    }
    if (keys.length > MAX_OBJECT_KEYS) {
      throw new Error('expected JSON object exceeds key bound');
    }
    const snappedObj = {};
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const child = snapshotJsonTree(readOwnProp(value, key), seen, depth + 1);
      OBJ_DEFINE_PROPERTY(snappedObj, key, {
        value: child,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return snappedObj;
  } finally {
    seen.delete(value);
  }
}

function cmpCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function readAcceptOption(options, defaultValue) {
  if (options === undefined) return defaultValue;
  if (!isPlainRecord(options)) {
    throw new TypeError('conformance options must be a plain object');
  }
  if (!safeHasOwn(options, 'accept')) return defaultValue;
  const accept = readOwnProp(options, 'accept');
  if (accept === undefined) return defaultValue;
  if (typeof accept !== 'boolean') {
    throw new TypeError('conformance option accept must be a boolean');
  }
  return accept;
}

function isDirectEntrypoint() {
  if (!process.argv[1]) return false;
  const selfPath = fileURLToPath(import.meta.url);
  try {
    return realpathSync(process.argv[1]) === realpathSync(selfPath);
  } catch {
    return path.resolve(process.argv[1]) === selfPath;
  }
}

export function validateCapsuleExpected(expected) {
  if (!isPlainRecord(expected)) {
    throw new TypeError('capsule expected.json must be a plain object');
  }
  const snapped = snapshotJsonTree(expected);
  if (!safeHasOwn(snapped, 'cases') || !ARRAY_IS_ARRAY(snapped.cases)) {
    throw new Error('expected.json must define a non-empty cases array');
  }
  const entries = snapped.cases;
  if (entries.length === 0) {
    throw new Error('expected.json must define a non-empty cases array');
  }
  const seen = new Set();
  const cases = [];
  for (let i = 0; i < entries.length; i += 1) {
    const name = entries[i];
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new Error(`expected.cases[${i}] must be a non-empty string`);
    }
    if (seen.has(name)) {
      throw new Error(
        `expected.json cases must not contain duplicates: ${name}`
      );
    }
    seen.add(name);
    cases.push(name);
  }
  return cases;
}

export async function runCapsuleConformance() {
  const done = new Set();
  function finish(name) {
    assert.equal(done.has(name), false, `duplicate conformance case: ${name}`);
    done.add(name);
  }
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('alpha'), meta: {} },
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('beta'),
        meta: { label: 'b' },
      },
    ],
  });
  const selected = image.objects[1];
  assert.equal(
    knowledgeObjectIdV1({
      kind: selected.kind,
      bytes: selected.bytes,
      meta: selected.meta,
    }),
    selected.id
  );
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [selected.id],
  });
  const encoded = encodeKnowledgeCapsuleV1(capsule);
  const decoded = decodeKnowledgeCapsuleV1(encoded);
  assert.deepEqual(
    encodeKnowledgeCapsuleV1(decoded),
    encoded,
    'capsule encode/decode must round-trip deterministically'
  );
  assert.equal(
    verifyKnowledgeCapsuleV1(decoded, image.stateRoot).stateRoot,
    image.stateRoot
  );
  assert.equal(decoded.objects.length, 1);
  assert.deepEqual(
    decoded.objectIds,
    image.objects.map((object) => object.id)
  );
  finish('valid-capsule');

  const swapped = {
    ...decoded,
    objects: decoded.objects.map((object) => ({
      ...object,
      bytes: new TextEncoder().encode('swapped'),
    })),
  };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(swapped, image.stateRoot),
    /object id mismatch/
  );
  finish('swapped-object-body');

  const shortened = { ...decoded, objectIds: [selected.id] };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(shortened, image.stateRoot),
    /object root mismatch/
  );
  finish('object-root-mismatch');

  const mutated = {
    ...decoded,
    commit: {
      ...decoded.commit,
      eventRoot: `sha256-${'11'.repeat(32)}`,
    },
  };
  assert.throws(
    () => verifyKnowledgeCapsuleV1(mutated, image.stateRoot),
    /state root mismatch/
  );
  finish('state-root-mismatch');

  const expectedCases = validateCapsuleExpected(
    JSON.parse(
      UTF8_FATAL.decode(readFileSync(path.join(here, 'expected.json')))
    )
  );
  const sortedDone = [...done].sort(cmpCodeUnit);
  assert.deepEqual(sortedDone, [...expectedCases].sort(cmpCodeUnit));
  return { cases: sortedDone, stateRoot: image.stateRoot };
}

if (isDirectEntrypoint()) {
  runCapsuleConformance().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
