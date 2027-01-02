/**
 * Public Cortex vectors.
 *
 * Small redistributable packs. They do not edit KAR v1, coverage v1, or
 * composition v1. Lock roots and statuses. Do not lock evidence text.
 *
 *   node conformance/cortex/v1/run.mjs
 *   CORTEX_V1_ACCEPT=1 node conformance/cortex/v1/run.mjs
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { types as utilTypes } from 'node:util';
import {
  buildPack,
  createKnowledgeImageV5,
} from '../../../packages/core/dist/index.js';
import {
  askCortex,
  createCortexSession,
  verifyCortexAnswer,
} from '../../../packages/core/dist/cortex/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_EXPECTED_PATH = path.join(here, 'expected.json');
export const DEFAULT_STORED_TRACE_PATH = path.join(
  here,
  'trace-core-6.2.6.json'
);
const MAX_VECTOR_FILE_BYTES = 10 * 1024 * 1024;
const READ_CHUNK_BYTES = 65536;
const BASE64_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const encoder = new TextEncoder();
const utf8Fatal = new TextDecoder('utf-8', { fatal: true });

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const PROMISE_THEN = Promise.prototype.then;
const REFLECT_APPLY = Reflect.apply;
const NOOP = () => {};
const WEAK_PROBE = {};
const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
const ARRAY_ITERATOR_PROTO = OBJ_GET_PROTO([][Symbol.iterator]());
const STRING_ITERATOR_PROTO = OBJ_GET_PROTO(''[Symbol.iterator]());
const REGEXP_STRING_ITERATOR_PROTO = OBJ_GET_PROTO('a'.matchAll(/a/g));
const MAP_ITERATOR_PROTO = OBJ_GET_PROTO(new Map().values());
const SET_ITERATOR_PROTO = OBJ_GET_PROTO(new Set().values());

const WELL_KNOWN_SYMBOLS = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => Symbol[key])
    .filter((entry) => typeof entry === 'symbol')
);

function getProtoGetter(proto, key) {
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

function makeVerifiedProbe(fn, args, sampleFactory) {
  if (typeof fn !== 'function') return undefined;
  let sampleNull;
  let sampleObj;
  try {
    sampleNull = Object.setPrototypeOf(sampleFactory(), null);
    sampleObj = Object.setPrototypeOf(sampleFactory(), Object.prototype);
  } catch {
    return undefined;
  }
  const plainFixtures = [
    {},
    Object.create(null),
    {
      name: 'x',
      message: 'y',
      code: 1,
      type: 't',
      locked: false,
      status: 200,
      method: 'GET',
      baseName: 'en',
      href: 'https://example.com/',
      aborted: false,
      size: 1,
      encoding: 'utf-8',
      readable: {},
      next: NOOP,
    },
  ];
  for (const plain of plainFixtures) {
    let rejected = false;
    try {
      REFLECT_APPLY(fn, plain, args);
    } catch {
      rejected = true;
    }
    if (!rejected) return undefined;
  }
  try {
    REFLECT_APPLY(fn, sampleNull, args);
    REFLECT_APPLY(fn, sampleObj, args);
    return [fn, args];
  } catch {
    return undefined;
  }
}

const BUILTIN_PROTOTYPES = new Set(
  [
    RegExp.prototype,
    Date.prototype,
    Map.prototype,
    Set.prototype,
    WeakMap.prototype,
    WeakSet.prototype,
    typeof WeakRef === 'function' ? WeakRef.prototype : undefined,
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype
      : undefined,
    Promise.prototype,
    Error.prototype,
    ArrayBuffer.prototype,
    typeof SharedArrayBuffer === 'function'
      ? SharedArrayBuffer.prototype
      : undefined,
    DataView.prototype,
    TYPED_ARRAY_PROTO,
    ARRAY_ITERATOR_PROTO,
    STRING_ITERATOR_PROTO,
    REGEXP_STRING_ITERATOR_PROTO,
    MAP_ITERATOR_PROTO,
    SET_ITERATOR_PROTO,
    typeof URL === 'function' ? URL.prototype : undefined,
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype
      : undefined,
    typeof AbortSignal === 'function' ? AbortSignal.prototype : undefined,
    typeof AbortController === 'function'
      ? AbortController.prototype
      : undefined,
    typeof Blob === 'function' ? Blob.prototype : undefined,
    typeof TextEncoder === 'function' ? TextEncoder.prototype : undefined,
    typeof TextDecoder === 'function' ? TextDecoder.prototype : undefined,
    typeof DOMException === 'function' ? DOMException.prototype : undefined,
    typeof EventTarget === 'function' ? EventTarget.prototype : undefined,
    typeof Event === 'function' ? Event.prototype : undefined,
    typeof ReadableStream === 'function' ? ReadableStream.prototype : undefined,
    typeof WritableStream === 'function' ? WritableStream.prototype : undefined,
    typeof TransformStream === 'function'
      ? TransformStream.prototype
      : undefined,
    typeof Headers === 'function' ? Headers.prototype : undefined,
    typeof FormData === 'function' ? FormData.prototype : undefined,
    typeof Response === 'function' ? Response.prototype : undefined,
    typeof Request === 'function' ? Request.prototype : undefined,
    typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
      ? Intl.DateTimeFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function'
      ? Intl.NumberFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
      ? Intl.Collator.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function'
      ? Intl.PluralRules.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function'
      ? Intl.RelativeTimeFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.ListFormat === 'function'
      ? Intl.ListFormat.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? Intl.Segmenter.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? Intl.DisplayNames.prototype
      : undefined,
    typeof Intl !== 'undefined' && typeof Intl.Locale === 'function'
      ? Intl.Locale.prototype
      : undefined,
  ].filter((proto) => proto && typeof proto === 'object')
);

const SLOT_PROBES = (() => {
  const probes = [];
  const add = (probe) => {
    if (probe) probes.push(probe);
  };
  const addProtoGetters = (ctor, keys, sampleFactory) => {
    if (typeof ctor !== 'function') return;
    for (const key of keys) {
      const probe = makeVerifiedProbe(
        getProtoGetter(ctor.prototype, key),
        [],
        sampleFactory
      );
      if (probe) {
        probes.push(probe);
        break;
      }
    }
    for (const sym of Object.getOwnPropertySymbols(ctor.prototype)) {
      if (Symbol.keyFor(sym) !== undefined || WELL_KNOWN_SYMBOLS.has(sym)) {
        continue;
      }
      const probe = makeVerifiedProbe(
        getProtoGetter(ctor.prototype, sym),
        [],
        sampleFactory
      );
      if (probe) probes.push(probe);
    }
  };

  if (typeof WeakRef === 'function') {
    add(makeVerifiedProbe(WeakRef.prototype.deref, [], () => new WeakRef({})));
  }
  if (typeof FinalizationRegistry === 'function') {
    add(
      makeVerifiedProbe(
        FinalizationRegistry.prototype.unregister,
        [WEAK_PROBE],
        () => new FinalizationRegistry(NOOP)
      )
    );
  }
  addProtoGetters(
    typeof URL === 'function' ? URL : undefined,
    ['href'],
    () => new URL('https://example.com')
  );
  if (typeof URLSearchParams === 'function') {
    add(
      makeVerifiedProbe(
        URLSearchParams.prototype.has,
        [''],
        () => new URLSearchParams('a=1')
      )
    );
  }
  addProtoGetters(
    typeof AbortSignal === 'function' ? AbortSignal : undefined,
    ['aborted'],
    () => new AbortController().signal
  );
  addProtoGetters(
    typeof AbortController === 'function' ? AbortController : undefined,
    ['signal'],
    () => new AbortController()
  );
  addProtoGetters(
    typeof Blob === 'function' ? Blob : undefined,
    ['size'],
    () => new Blob(['x'])
  );
  addProtoGetters(
    typeof TextEncoder === 'function' ? TextEncoder : undefined,
    ['encoding'],
    () => new TextEncoder()
  );
  addProtoGetters(
    typeof TextDecoder === 'function' ? TextDecoder : undefined,
    ['encoding'],
    () => new TextDecoder()
  );
  addProtoGetters(
    typeof DOMException === 'function' ? DOMException : undefined,
    ['name', 'message', 'code'],
    () => new DOMException('')
  );
  if (typeof EventTarget === 'function') {
    add(
      makeVerifiedProbe(
        EventTarget.prototype.removeEventListener,
        ['x', NOOP],
        () => new EventTarget()
      )
    );
    addProtoGetters(EventTarget, [], () => new EventTarget());
  }
  addProtoGetters(
    typeof Event === 'function' ? Event : undefined,
    ['type'],
    () => new Event('x')
  );
  addProtoGetters(
    typeof ReadableStream === 'function' ? ReadableStream : undefined,
    ['locked'],
    () => new ReadableStream()
  );
  addProtoGetters(
    typeof WritableStream === 'function' ? WritableStream : undefined,
    ['locked'],
    () => new WritableStream()
  );
  addProtoGetters(
    typeof TransformStream === 'function' ? TransformStream : undefined,
    ['readable'],
    () => new TransformStream()
  );
  if (typeof Headers === 'function') {
    add(makeVerifiedProbe(Headers.prototype.has, ['x'], () => new Headers()));
    addProtoGetters(Headers, [], () => new Headers());
  }
  if (typeof FormData === 'function') {
    add(makeVerifiedProbe(FormData.prototype.has, ['x'], () => new FormData()));
    addProtoGetters(FormData, [], () => new FormData());
  }
  addProtoGetters(
    typeof Response === 'function' ? Response : undefined,
    ['status'],
    () => new Response('x')
  );
  addProtoGetters(
    typeof Request === 'function' ? Request : undefined,
    ['method'],
    () => new Request('https://example.com')
  );
  if (typeof Intl !== 'undefined') {
    if (typeof Intl.DateTimeFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.DateTimeFormat.prototype.resolvedOptions,
          [],
          () => new Intl.DateTimeFormat('en')
        )
      );
    }
    if (typeof Intl.NumberFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.NumberFormat.prototype.resolvedOptions,
          [],
          () => new Intl.NumberFormat('en')
        )
      );
    }
    if (typeof Intl.Collator === 'function') {
      add(
        makeVerifiedProbe(
          Intl.Collator.prototype.resolvedOptions,
          [],
          () => new Intl.Collator('en')
        )
      );
    }
    if (typeof Intl.PluralRules === 'function') {
      add(
        makeVerifiedProbe(
          Intl.PluralRules.prototype.resolvedOptions,
          [],
          () => new Intl.PluralRules('en')
        )
      );
    }
    if (typeof Intl.RelativeTimeFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.RelativeTimeFormat.prototype.resolvedOptions,
          [],
          () => new Intl.RelativeTimeFormat('en')
        )
      );
    }
    if (typeof Intl.ListFormat === 'function') {
      add(
        makeVerifiedProbe(
          Intl.ListFormat.prototype.resolvedOptions,
          [],
          () => new Intl.ListFormat('en')
        )
      );
    }
    if (typeof Intl.Segmenter === 'function') {
      add(
        makeVerifiedProbe(
          Intl.Segmenter.prototype.resolvedOptions,
          [],
          () => new Intl.Segmenter('en')
        )
      );
    }
    if (typeof Intl.DisplayNames === 'function') {
      add(
        makeVerifiedProbe(
          Intl.DisplayNames.prototype.resolvedOptions,
          [],
          () => new Intl.DisplayNames('en', { type: 'region' })
        )
      );
    }
    addProtoGetters(
      typeof Intl.Locale === 'function' ? Intl.Locale : undefined,
      ['baseName'],
      () => new Intl.Locale('en')
    );
  }
  add(
    makeVerifiedProbe(ARRAY_ITERATOR_PROTO?.next, [], () =>
      [][Symbol.iterator]()
    )
  );
  add(
    makeVerifiedProbe(STRING_ITERATOR_PROTO?.next, [], () =>
      ''[Symbol.iterator]()
    )
  );
  add(
    makeVerifiedProbe(REGEXP_STRING_ITERATOR_PROTO?.next, [], () =>
      'a'.matchAll(/a/g)
    )
  );
  return probes;
})();

const INSTANCE_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  const sampleFactories = [
    () => (typeof DOMException === 'function' ? new DOMException('') : null),
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof Headers === 'function' ? new Headers() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response('x') : null),
    () =>
      typeof Request === 'function' ? new Request('https://example.com') : null,
    () => (typeof ReadableStream === 'function' ? new ReadableStream() : null),
    () => (typeof WritableStream === 'function' ? new WritableStream() : null),
    () =>
      typeof TransformStream === 'function' ? new TransformStream() : null,
    () =>
      typeof AbortController === 'function'
        ? new AbortController().signal
        : null,
    () =>
      typeof AbortController === 'function' ? new AbortController() : null,
    () => (typeof Blob === 'function' ? new Blob(['x']) : null),
    () => (typeof TextEncoder === 'function' ? new TextEncoder() : null),
    () => (typeof TextDecoder === 'function' ? new TextDecoder() : null),
  ];
  for (const factory of sampleFactories) {
    try {
      const sample = factory();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)) {
          syms.add(sym);
        }
      }
    } catch {
      // ignore unavailable built-in
    }
  }
  return [...syms];
})();

function hasOwn(record, key) {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

function safeOwnField(record, key, label) {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    throw new TypeError(`${label} is not accessible`);
  }
}

function suppressIfPromise(value) {
  try {
    if (utilTypes.isPromise(value)) {
      const handled = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      if (handled && typeof handled === 'object') {
        try {
          REFLECT_APPLY(PROMISE_THEN, handled, [NOOP, NOOP]);
        } catch {
          // ignore
        }
      }
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function hasExoticBrand(value) {
  if (suppressIfPromise(value)) {
    return true;
  }
  if (BUILTIN_PROTOTYPES.has(value)) {
    return true;
  }
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (value[Symbol.toStringTag] !== undefined) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value) ||
      utilTypes.isCryptoKey(value) ||
      utilTypes.isKeyObject(value) ||
      utilTypes.isExternal(value)
    ) {
      return true;
    }
  } catch {
    return true;
  }
  if (INSTANCE_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of INSTANCE_BRAND_SYMBOLS) {
        if (hasOwn(value, sym)) return true;
      }
    } catch {
      return true;
    }
  }
  for (const [fn, args] of SLOT_PROBES) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  if (suppressIfPromise(value)) return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasOwn(value, '__proto__')) return false;
    Reflect.ownKeys(value);
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function isPlainArray(value) {
  if (value === null || typeof value !== 'object') return false;
  if (suppressIfPromise(value)) return false;
  try {
    if (!Array.isArray(value)) return false;
    if (OBJ_GET_PROTO(value) !== Array.prototype) return false;
    if (hasOwn(value, Symbol.toStringTag) || hasOwn(value, '__proto__')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function snapshotDenseArray(value, label, minLength = 0) {
  if (!isPlainArray(value)) {
    throw new TypeError(`${label} must be a plain array`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length is not accessible`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < minLength
  ) {
    throw new RangeError(`${label} must have length >= ${minLength}`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let entry;
    try {
      present = hasOwn(value, i);
      entry = present ? value[i] : undefined;
    } catch {
      throw new TypeError(`${label}[${i}] is not accessible`);
    }
    if (!present) {
      throw new TypeError(`${label} must not be sparse`);
    }
    out.push(entry);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(`${label} length is not accessible`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} length changed during inspection`);
  }
  return out;
}

function getErrCode(err) {
  if (err === null || typeof err !== 'object') return undefined;
  try {
    return typeof err.code === 'string' ? err.code : undefined;
  } catch {
    return undefined;
  }
}

function isAllowedDarwinSystemSymlink(prefix) {
  if (process.platform !== 'darwin') return false;
  if (prefix !== '/var' && prefix !== '/tmp' && prefix !== '/etc') return false;
  try {
    return realpathSync(prefix) === `/private${prefix}`;
  } catch {
    return false;
  }
}

function assertSafeAncestors(resolvedPath) {
  const dir = path.dirname(resolvedPath);
  const parsed = path.parse(dir);
  const rel = dir.slice(parsed.root.length);
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  let cursor = parsed.root;
  for (const part of parts) {
    cursor = path.join(cursor, part);
    let st = null;
    try {
      st = lstatSync(cursor);
    } catch (err) {
      if (getErrCode(err) === 'ENOENT') break;
      throw err;
    }
    if (st.isSymbolicLink()) {
      if (isAllowedDarwinSystemSymlink(cursor)) continue;
      throw new Error(`Refusing to traverse symbolic link ancestor: ${cursor}`);
    }
    if (!st.isDirectory()) {
      throw new Error(`Refusing to traverse non-directory ancestor: ${cursor}`);
    }
  }
}

function validateFilePath(filePath, label) {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0')
  ) {
    throw new TypeError(
      `${label} must be a non-empty path string without NUL bytes`
    );
  }
  if (/[\\/]$/.test(filePath)) {
    throw new TypeError(`${label} must not end with a path separator`);
  }
  const resolved = path.resolve(filePath);
  assertSafeAncestors(resolved);
  return resolved;
}

function assertSafeLeafForRead(resolvedPath) {
  const lst = lstatSync(resolvedPath);
  if (lst.isSymbolicLink()) {
    throw new Error(`Refusing to read symbolic link: ${resolvedPath}`);
  }
  if (!lst.isFile()) {
    throw new Error(`Refusing to read non-regular file: ${resolvedPath}`);
  }
}

function assertSafeLeafForWrite(resolvedPath) {
  let existing = null;
  try {
    existing = lstatSync(resolvedPath);
  } catch (err) {
    if (getErrCode(err) !== 'ENOENT') throw err;
  }
  if (existing !== null) {
    if (existing.isSymbolicLink()) {
      throw new Error(`Refusing to overwrite symbolic link: ${resolvedPath}`);
    }
    if (existing.isDirectory()) {
      throw new Error(`Refusing to overwrite directory: ${resolvedPath}`);
    }
    if (!existing.isFile()) {
      throw new Error(
        `Refusing to overwrite non-regular file: ${resolvedPath}`
      );
    }
  }
}

function assertNoOwnProtoKeys(value, depth = 0) {
  if (depth > 64) {
    throw new RangeError('JSON nesting depth exceeds limit');
  }
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoOwnProtoKeys(value[i], depth + 1);
    }
    return;
  }
  if (hasOwn(value, '__proto__')) {
    throw new TypeError('JSON object must not contain an own __proto__ key');
  }
  for (const key of Object.keys(value)) {
    assertNoOwnProtoKeys(value[key], depth + 1);
  }
}

export function readJsonFileStrict(filePath) {
  const resolved = validateFilePath(filePath, 'filePath');
  assertSafeLeafForRead(resolved);
  let flags = fsConstants.O_RDONLY;
  if (typeof fsConstants.O_NOFOLLOW === 'number') {
    flags |= fsConstants.O_NOFOLLOW;
  }
  let fd = null;
  try {
    fd = openSync(resolved, flags);
    const fst = fstatSync(fd);
    if (!fst.isFile()) {
      throw new Error(`Refusing to read non-regular file: ${resolved}`);
    }
    if (fst.size > MAX_VECTOR_FILE_BYTES) {
      throw new RangeError(`JSON file exceeds byte limit: ${resolved}`);
    }
    const chunks = [];
    let total = 0;
    const scratch = Buffer.alloc(READ_CHUNK_BYTES);
    while (true) {
      const n = readSync(fd, scratch, 0, scratch.length, null);
      if (n <= 0) break;
      total += n;
      if (total > MAX_VECTOR_FILE_BYTES) {
        throw new RangeError(`JSON file exceeds byte limit: ${resolved}`);
      }
      const copy = new Uint8Array(n);
      copy.set(scratch.subarray(0, n));
      chunks.push(copy);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const text = utf8Fatal.decode(bytes);
    const parsed = JSON.parse(text);
    assertNoOwnProtoKeys(parsed);
    return parsed;
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
  }
}

export function writeReportAtomic(outPath, serialized) {
  if (typeof serialized !== 'string') {
    throw new TypeError('serialized payload must be a string');
  }
  const resolved = validateFilePath(outPath, 'outPath');
  assertSafeLeafForWrite(resolved);
  const dir = path.dirname(resolved);
  mkdirSync(dir, { recursive: true });
  assertSafeAncestors(resolved);
  assertSafeLeafForWrite(resolved);
  const tmpName = `.${path.basename(resolved)}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  let fd = null;
  let tempCreated = false;
  try {
    fd = openSync(
      tmpPath,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL,
      0o644
    );
    tempCreated = true;
    writeFileSync(fd, serialized, 'utf8');
    closeSync(fd);
    fd = null;
    assertSafeAncestors(resolved);
    assertSafeLeafForWrite(resolved);
    renameSync(tmpPath, resolved);
  } catch (err) {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
    if (tempCreated) {
      try {
        rmSync(tmpPath, { force: true });
      } catch {
        // ignore cleanup failure
      }
    }
    throw err;
  }
  return resolved;
}

export function parseAcceptFlag(value) {
  if (value === undefined || value === '' || value === '0' || value === false) {
    return false;
  }
  if (value === '1' || value === true) {
    return true;
  }
  throw new RangeError(
    'CORTEX_V1_ACCEPT must be unset, "0", or "1" (or boolean)'
  );
}

export function decodeBase64Strict(value) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length % 4 !== 0 ||
    !BASE64_PATTERN.test(value)
  ) {
    throw new TypeError('stored.image must be a valid canonical base64 string');
  }
  const buf = Buffer.from(value, 'base64');
  if (buf.length === 0 || buf.toString('base64') !== value) {
    throw new TypeError('stored.image is not canonical base64');
  }
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
}

export function hasProvenClaim(answer) {
  if (!isPlainRecord(answer)) {
    throw new TypeError('answer must be a plain object');
  }
  let serialized;
  try {
    serialized = JSON.stringify(answer);
  } catch {
    throw new TypeError('answer must be JSON-serializable');
  }
  if (typeof serialized !== 'string') {
    throw new TypeError('answer must be JSON-serializable');
  }
  return serialized.toLowerCase().includes('proven');
}

export function validateStoredVector(stored) {
  if (!isPlainRecord(stored)) {
    throw new TypeError('stored vector must be a plain object');
  }
  const imageBytes = decodeBase64Strict(
    safeOwnField(stored, 'image', 'stored.image')
  );
  const trace = safeOwnField(stored, 'trace', 'stored.trace');
  if (!isPlainRecord(trace)) {
    throw new TypeError('stored.trace must be a plain object');
  }
  const question = safeOwnField(trace, 'question', 'stored.trace.question');
  if (typeof question !== 'string' || question.trim().length === 0) {
    throw new TypeError('stored.trace.question must be a non-empty string');
  }
  const receipt = safeOwnField(trace, 'receipt', 'stored.trace.receipt');
  if (!isPlainRecord(receipt)) {
    throw new TypeError('stored.trace.receipt must be a plain object');
  }
  const traceRoot = safeOwnField(
    receipt,
    'traceRoot',
    'stored.trace.receipt.traceRoot'
  );
  if (typeof traceRoot !== 'string' || traceRoot.length === 0) {
    throw new TypeError(
      'stored.trace.receipt.traceRoot must be a non-empty string'
    );
  }
  const answer = safeOwnField(trace, 'answer', 'stored.trace.answer');
  if (!isPlainRecord(answer)) {
    throw new TypeError('stored.trace.answer must be a plain object');
  }
  const gaps = safeOwnField(answer, 'gaps', 'stored.trace.answer.gaps');
  snapshotDenseArray(gaps, 'stored.trace.answer.gaps', 0);
  return { imageBytes, trace, question, traceRoot };
}

export async function runCortexConformance(options = {}) {
  if (!isPlainRecord(options)) {
    throw new TypeError('options must be a plain object');
  }
  const rawExpectedPath = safeOwnField(
    options,
    'expectedPath',
    'options.expectedPath'
  );
  const expectedPath =
    rawExpectedPath === undefined ? DEFAULT_EXPECTED_PATH : rawExpectedPath;
  const rawStoredPath = safeOwnField(
    options,
    'storedTracePath',
    'options.storedTracePath'
  );
  const storedTracePath =
    rawStoredPath === undefined ? DEFAULT_STORED_TRACE_PATH : rawStoredPath;
  const rawAccept = safeOwnField(options, 'accept', 'options.accept');
  const accept = parseAcceptFlag(
    rawAccept === undefined ? process.env.CORTEX_V1_ACCEPT : rawAccept
  );
  const rawLog = safeOwnField(options, 'log', 'options.log');
  if (rawLog !== undefined && typeof rawLog !== 'boolean') {
    throw new TypeError('options.log must be a boolean');
  }
  const shouldLog = rawLog ?? true;

  // Validate both paths and read/validate stored vector upfront before running Cortex sessions
  const resolvedExpectedPath = validateFilePath(expectedPath, 'expectedPath');
  if (accept) {
    assertSafeLeafForWrite(resolvedExpectedPath);
  } else {
    assertSafeLeafForRead(resolvedExpectedPath);
  }
  const storedRaw = readJsonFileStrict(storedTracePath);
  const stored = validateStoredVector(storedRaw);
  const expected = accept ? null : readJsonFileStrict(resolvedExpectedPath);
  if (!accept && !isPlainRecord(expected)) {
    throw new TypeError('expected.json must contain a plain JSON object');
  }

  const pack = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
    { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
  ]);
  const v5 = createKnowledgeImageV5({
    actor: 'cortex-conformance',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('The valve inspection passed.'),
        meta: { source: 'a.txt' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('The pump was replaced.'),
        meta: { source: 'b.txt' },
      },
    ],
  });

  const v4Session = await createCortexSession({ image: pack });
  const found = await askCortex(v4Session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
  const abstained = await askCortex(v4Session, {
    question: 'valve inspection',
    mode: 'evidence_answer',
  });
  const v5Session = await createCortexSession({ image: v5.bytes });
  const v5Found = await askCortex(v5Session, {
    question: 'valve',
    mode: 'find_relevant',
  });

  const tampered = JSON.parse(JSON.stringify(found));
  tampered.answer.gaps.push({
    subquestion: found.question,
    reason: 'tampered',
  });
  const tamper = await verifyCortexAnswer({
    image: pack,
    question: found.question,
    result: tampered,
  });
  const replay = await verifyCortexAnswer({
    image: pack,
    question: found.question,
    result: found,
  });
  const abstainedReplay = await verifyCortexAnswer({
    image: pack,
    question: abstained.question,
    result: abstained,
  });
  const v5Replay = await verifyCortexAnswer({
    image: v5.bytes,
    question: v5Found.question,
    result: v5Found,
  });

  // A trace is stored and checked later, often by a newer core.
  const storedReplay = await verifyCortexAnswer({
    image: stored.imageBytes,
    question: stored.question,
    result: stored.trace,
  });
  const storedTampered = JSON.parse(JSON.stringify(stored.trace));
  storedTampered.answer.gaps.push({
    subquestion: stored.question,
    reason: 'tampered',
  });
  const storedTamper = await verifyCortexAnswer({
    image: stored.imageBytes,
    question: stored.question,
    result: storedTampered,
  });

  assert.equal(Array.isArray(found.rounds) && found.rounds.length > 0, true);
  assert.equal(
    Array.isArray(v5Found.rounds) && v5Found.rounds.length > 0,
    true
  );
  const modelRequiredGap = abstained.answer.gaps.find(
    (gap) => gap && gap.reason === 'model-required'
  );
  assert.ok(modelRequiredGap, 'expected model-required gap on abstained trace');

  const actual = {
    v4Find: {
      status: found.answer.status,
      hitCount: found.selectedEvidence.length,
      receiptKind: found.rounds[0].queryReceipt.kind,
      traceRoot: found.receipt.traceRoot,
      answerRoot: found.receipt.answerRoot,
      evidenceRoot: found.receipt.evidenceRoot,
    },
    v4Abstain: {
      status: abstained.answer.status,
      gap: modelRequiredGap.reason,
      traceRoot: abstained.receipt.traceRoot,
    },
    v5Find: {
      status: v5Found.answer.status,
      receiptKind: v5Found.rounds[0].queryReceipt.kind,
      traceRoot: v5Found.receipt.traceRoot,
      answerRoot: v5Found.receipt.answerRoot,
      evidenceRoot: v5Found.receipt.evidenceRoot,
    },
    tamperCode: tamper.code,
  };

  assert.equal(replay.ok, true, replay.message);
  assert.equal(abstainedReplay.ok, true, abstainedReplay.message);
  assert.equal(v5Replay.ok, true, v5Replay.message);
  assert.equal(storedReplay.ok, true, storedReplay.message);
  assert.equal(storedTamper.ok, false);
  assert.notEqual(stored.traceRoot, found.receipt.traceRoot);
  assert.equal(tamper.ok, false);
  assert.equal(typeof tamper.code === 'string' && tamper.code.length > 0, true);
  assert.equal(found.answer.text, '');
  assert.equal(v5Found.answer.text, '');
  assert.equal(abstained.answer.text, '');
  assert.equal(hasProvenClaim(found.answer), false);
  assert.equal(hasProvenClaim(v5Found.answer), false);
  assert.equal(hasProvenClaim(abstained.answer), false);

  if (accept) {
    writeReportAtomic(
      resolvedExpectedPath,
      `${JSON.stringify(actual, null, 2)}\n`
    );
    if (shouldLog) {
      console.log(`Wrote ${expectedPath}`);
    }
  } else {
    assert.deepEqual(actual, expected);
    if (shouldLog) {
      console.log('cortex v1 conformance matched the locked roots.');
    }
  }
  return actual;
}

function isDirectMain(metaUrl) {
  const entry = process.argv[1];
  if (typeof entry !== 'string' || entry.length === 0) return false;
  let scriptPath = fileURLToPath(metaUrl);
  let argvPath = path.resolve(entry);
  try {
    scriptPath = realpathSync(scriptPath);
  } catch {
    // fall back to unresolved path
  }
  try {
    argvPath = realpathSync(argvPath);
  } catch {
    // fall back to unresolved path
  }
  if (process.platform === 'win32') {
    return scriptPath.toLowerCase() === argvPath.toLowerCase();
  }
  return scriptPath === argvPath;
}

if (isDirectMain(import.meta.url)) {
  await runCortexConformance();
}
