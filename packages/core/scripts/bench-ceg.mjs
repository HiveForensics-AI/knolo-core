/**
 * CEG compiler scaling. Full rebuild only.
 * Does not write docs/kar/benchmarks.json.
 *
 *   node --expose-gc scripts/bench-ceg.mjs
 */
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  constants as fsConstants,
  lstatSync,
  mkdirSync,
  openSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { types as utilTypes } from 'node:util';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  openEvidenceCatalog,
  resolveEvidenceSelector,
} from '../dist/experimental/kar/authoring/catalog.js';
import {
  compileCegSource,
  lintCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_OUT_PATH = path.resolve(
  here,
  '../../../docs/kar/ceg-benchmarks.json'
);
export const DEFAULT_SIZES = Object.freeze([100, 1000, 10000, 50000, 100000]);
export const DEFAULT_REBUILD_SIZE = 50000;
const encoder = new TextEncoder();

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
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

function ownField(record, key) {
  return hasOwn(record, key) ? record[key] : undefined;
}

function hasExoticBrand(value) {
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
      utilTypes.isPromise(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value)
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
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    Reflect.ownKeys(value);
    return !hasExoticBrand(value);
  } catch {
    return false;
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
      if (err && err.code === 'ENOENT') break;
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

function assertSafeLeaf(resolvedPath) {
  let existing = null;
  try {
    existing = lstatSync(resolvedPath);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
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

function validateOutPath(outPath) {
  if (
    typeof outPath !== 'string' ||
    outPath.trim().length === 0 ||
    outPath.includes('\0')
  ) {
    throw new TypeError(
      'outPath must be a non-empty path string without NUL bytes'
    );
  }
  if (/[\\/]$/.test(outPath)) {
    throw new TypeError('outPath must not end with a path separator');
  }
  const resolved = path.resolve(outPath);
  assertSafeAncestors(resolved);
  assertSafeLeaf(resolved);
  return resolved;
}

function atomicWriteUtf8(outPath, payload) {
  const resolved = validateOutPath(outPath);
  const dir = path.dirname(resolved);
  mkdirSync(dir, { recursive: true });
  assertSafeAncestors(resolved);
  assertSafeLeaf(resolved);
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
    writeFileSync(fd, payload, 'utf8');
    closeSync(fd);
    fd = null;
    assertSafeAncestors(resolved);
    assertSafeLeaf(resolved);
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
        // ignore temp cleanup failure
      }
    }
    throw err;
  }
  return resolved;
}

const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;

function toVerifiedUint8View(value) {
  if (!value || typeof value !== 'object') return null;
  let isU8 = false;
  try {
    isU8 = utilTypes.isUint8Array(value);
  } catch {
    return null;
  }
  if (!isU8) return null;
  if (
    typeof TYPED_ARRAY_COPY_WITHIN !== 'function' ||
    typeof TYPED_ARRAY_BUFFER !== 'function' ||
    typeof TYPED_ARRAY_BYTE_OFFSET !== 'function' ||
    typeof TYPED_ARRAY_BYTE_LENGTH !== 'function'
  ) {
    return null;
  }
  try {
    // O(1) guard: throws TypeError on detached and shrunk OOB resizable views
    // while succeeding on live ArrayBuffer, ResizableArrayBuffer, and SharedArrayBuffer views.
    REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    const buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []);
    const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []);
    const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []);
    new DataView(buffer, byteOffset, byteLength);
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    return null;
  }
}

function heap() {
  if (typeof global.gc === 'function') global.gc();
  return process.memoryUsage().heapUsed;
}

export function payloadEqual(left, right) {
  if (typeof left === 'string' && typeof right === 'string') {
    return left === right;
  }
  const leftView = toVerifiedUint8View(left);
  const rightView = toVerifiedUint8View(right);
  if (leftView !== null && rightView !== null) {
    if (leftView.byteLength !== rightView.byteLength) return false;
    for (let i = 0; i < leftView.byteLength; i += 1) {
      if (leftView[i] !== rightView[i]) return false;
    }
    return true;
  }
  throw new TypeError(
    'payloadEqual requires two strings or two live Uint8Array instances'
  );
}

export function assertSidecarChanged(before, after) {
  if (!isPlainRecord(before) || !isPlainRecord(after)) {
    throw new TypeError(
      'assertSidecarChanged requires two plain compilation result objects'
    );
  }
  let beforeBytes;
  let afterBytes;
  let beforeRoot;
  let afterRoot;
  try {
    beforeBytes = ownField(before, 'bytes');
    afterBytes = ownField(after, 'bytes');
    beforeRoot = ownField(before, 'semanticRoot');
    afterRoot = ownField(after, 'semanticRoot');
  } catch {
    throw new TypeError(
      'assertSidecarChanged failed to read compilation result fields'
    );
  }
  if (payloadEqual(beforeBytes, afterBytes)) {
    throw new Error('relation edit did not change the sidecar');
  }
  if (
    typeof beforeRoot !== 'string' ||
    beforeRoot.length === 0 ||
    typeof afterRoot !== 'string' ||
    afterRoot.length === 0 ||
    beforeRoot === afterRoot
  ) {
    throw new Error('relation edit did not change the semanticRoot');
  }
}

export function utf8ByteLength(value) {
  if (typeof value === 'string') return encoder.encode(value).byteLength;
  const view = toVerifiedUint8View(value);
  if (view !== null) return view.byteLength;
  throw new TypeError('utf8ByteLength requires a string or live Uint8Array');
}

export function validateIsoDate(value) {
  if (typeof value !== 'string') {
    throw new TypeError('generated date must be a YYYY-MM-DD string');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError('generated date must match YYYY-MM-DD');
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    throw new RangeError(
      `generated date is not a valid calendar date: ${value}`
    );
  }
  return value;
}

export function sourceFor(count, evidenceId) {
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) {
    throw new RangeError('count must be a positive safe integer');
  }
  if (typeof evidenceId !== 'string' || evidenceId.length === 0) {
    throw new TypeError('evidenceId must be a non-empty string');
  }
  const concepts = {};
  const relations = [];
  const bindings = [];
  for (let index = 0; index < count; index += 1) {
    const name = `n${String(index).padStart(6, '0')}`;
    concepts[name] = { label: `Node ${index}` };
    if (index > 0) {
      const previous = `n${String(index - 1).padStart(6, '0')}`;
      relations.push({ from: previous, type: 'permits', to: name });
    }
    bindings.push({
      concept: name,
      evidence: 'doc',
      requirements: ['req'],
      authority: index % 97,
    });
  }
  return {
    format: 'ceg-source-1',
    concepts,
    evidence: { doc: { objectId: evidenceId } },
    relations,
    bindings,
    requirements: ['req'],
  };
}

function validateSizes(sizes) {
  let isArr = false;
  let len = -1;
  try {
    isArr = Array.isArray(sizes);
    if (isArr) {
      len = sizes.length;
    }
  } catch {
    throw new RangeError(
      'sizes must be a non-empty array of positive integers'
    );
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 1 ||
    Object.is(len, -0)
  ) {
    throw new RangeError(
      'sizes must be a non-empty array of positive integers'
    );
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let curLen;
    let present = false;
    let count;
    try {
      curLen = sizes.length;
      present = hasOwn(sizes, i);
      if (present) count = sizes[i];
    } catch {
      throw new RangeError('sizes must be a dense array of positive integers');
    }
    if (!Object.is(curLen, len) || !present) {
      throw new RangeError('sizes must be a dense array');
    }
    if (
      typeof count !== 'number' ||
      !Number.isSafeInteger(count) ||
      count < 1
    ) {
      throw new RangeError('every size must be a positive safe integer');
    }
    out.push(count);
  }
  return out;
}

function validateLintDiagnostics(lintDiagnostics) {
  let isArr = false;
  let len = -1;
  try {
    isArr = Array.isArray(lintDiagnostics);
    if (isArr) {
      len = lintDiagnostics.length;
    }
  } catch {
    throw new TypeError(
      'lintFn must return a dense array of plain diagnostic objects'
    );
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(
      'lintFn must return a dense array of plain diagnostic objects'
    );
  }
  const errors = [];
  for (let i = 0; i < len; i += 1) {
    let curLen;
    let present = false;
    let entry;
    try {
      curLen = lintDiagnostics.length;
      present = hasOwn(lintDiagnostics, i);
      if (present) entry = lintDiagnostics[i];
    } catch {
      throw new TypeError(
        'lintFn must return a dense array of plain diagnostic objects'
      );
    }
    if (!Object.is(curLen, len) || !present || !isPlainRecord(entry)) {
      throw new TypeError(
        'lintFn must return a dense array of plain diagnostic objects'
      );
    }
    let severity;
    try {
      severity = ownField(entry, 'severity');
    } catch {
      throw new TypeError(
        'lintFn must return a dense array of plain diagnostic objects'
      );
    }
    if (severity === 'error') {
      errors.push(entry);
    }
  }
  return errors;
}

export function writeReportAtomic(outPath, report) {
  const serialized = JSON.stringify(report, null, 2);
  if (typeof serialized !== 'string') {
    throw new TypeError('report must serialize to valid JSON');
  }
  return atomicWriteUtf8(outPath, `${serialized}\n`);
}

export function runCegBenchmark(options = {}) {
  if (!isPlainRecord(options)) {
    throw new TypeError('options must be a plain object');
  }
  const rawSizes = ownField(options, 'sizes');
  const sizes = validateSizes(
    rawSizes === undefined ? DEFAULT_SIZES : rawSizes
  );
  const rawRebuildSize = ownField(options, 'rebuildSize');
  const rebuildSize =
    rawRebuildSize === undefined ? DEFAULT_REBUILD_SIZE : rawRebuildSize;
  if (
    typeof rebuildSize !== 'number' ||
    !Number.isSafeInteger(rebuildSize) ||
    rebuildSize < 2
  ) {
    throw new RangeError('rebuildSize must be a safe integer >= 2');
  }
  const rawGenerated = ownField(options, 'generated');
  const generated =
    rawGenerated !== undefined
      ? validateIsoDate(rawGenerated)
      : new Date().toISOString().slice(0, 10);
  const rawWriteFile = ownField(options, 'writeFile');
  const shouldWrite = rawWriteFile === undefined ? true : rawWriteFile;
  if (typeof shouldWrite !== 'boolean') {
    throw new TypeError('writeFile must be a boolean');
  }
  const rawOutPath = ownField(options, 'outPath');
  const outPath = rawOutPath === undefined ? DEFAULT_OUT_PATH : rawOutPath;
  if (shouldWrite) {
    validateOutPath(outPath);
  }
  const rawLog = ownField(options, 'log');
  const log = rawLog === undefined ? console.log : rawLog;
  if (typeof log !== 'function') {
    throw new TypeError('log must be a function');
  }
  const rawLintFn = ownField(options, 'lintFn');
  const lintFn = rawLintFn === undefined ? lintCegSource : rawLintFn;
  if (typeof lintFn !== 'function') {
    throw new TypeError('lintFn must be a function');
  }
  const rawCompileFn = ownField(options, 'compileFn');
  const compileFn =
    rawCompileFn === undefined ? compileCegSource : rawCompileFn;
  if (typeof compileFn !== 'function') {
    throw new TypeError('compileFn must be a function');
  }

  const image = createKnowledgeImageV5({
    actor: 'ceg-bench',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('bench evidence'),
        meta: { source: 'bench.md' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  if (!opened.ok) throw new Error(JSON.stringify(opened.diagnostics));
  const evidenceId = opened.catalog.objects[0].id;
  const rows = [];

  for (const count of sizes) {
    const source = sourceFor(count, evidenceId);
    const text = JSON.stringify(source);
    const parseStart = performance.now();
    const parsed = parseCegSource(text);
    const parseMs = performance.now() - parseStart;
    if (!parsed.ok) {
      throw new Error(
        `parse ${count} ${JSON.stringify(parsed.diagnostics.slice(0, 3))}`
      );
    }
    const beforeLint = heap();
    const lintStart = performance.now();
    const lintDiagnostics = lintFn(parsed.source, {
      catalog: opened.catalog,
    });
    const lintMs = performance.now() - lintStart;
    const lintErrors = validateLintDiagnostics(lintDiagnostics);
    if (lintErrors.length > 0) {
      throw new Error(
        `lint ${count} ${JSON.stringify(lintErrors.slice(0, 3))}`
      );
    }
    const resolveStart = performance.now();
    const resolved = resolveEvidenceSelector(
      parsed.source.evidence.doc,
      opened.catalog,
      'evidence.doc'
    );
    const resolveMs = performance.now() - resolveStart;
    if (!resolved.ok) throw new Error(`resolve ${count}`);
    const beforeCompile = heap();
    const compileStart = performance.now();
    const compiled = compileFn({
      source: parsed.source,
      image: image.bytes,
      catalog: opened.catalog,
    });
    const compileMs = performance.now() - compileStart;
    const afterCompile = heap();
    if (!isPlainRecord(compiled)) {
      throw new TypeError('compileFn must return a plain compilation object');
    }
    if (ownField(compiled, 'ok') !== true) {
      const diags = Array.isArray(ownField(compiled, 'diagnostics'))
        ? compiled.diagnostics.slice(0, 3)
        : [];
      throw new Error(`compile ${count} ${JSON.stringify(diags)}`);
    }
    rows.push({
      nodes: count,
      relations: count - 1,
      bindings: count,
      sourceBytes: utf8ByteLength(text),
      sidecarBytes: utf8ByteLength(ownField(compiled, 'bytes')),
      parseMs: Number(parseMs.toFixed(3)),
      lintMs: Number(lintMs.toFixed(3)),
      resolveMs: Number(resolveMs.toFixed(3)),
      compileMs: Number(compileMs.toFixed(3)),
      heapBeforeLint: beforeLint,
      heapBeforeCompile: beforeCompile,
      heapAfterCompile: afterCompile,
      semanticRoot: ownField(compiled, 'semanticRoot'),
    });
    log(JSON.stringify(rows[rows.length - 1]));
  }

  const changed = sourceFor(rebuildSize, evidenceId);
  const fullStart = performance.now();
  const full = compileFn({
    source: changed,
    image: image.bytes,
    catalog: opened.catalog,
  });
  const fullMs = performance.now() - fullStart;
  changed.relations[0].type = 'prohibits';
  const againStart = performance.now();
  const again = compileFn({
    source: changed,
    image: image.bytes,
    catalog: opened.catalog,
  });
  const againMs = performance.now() - againStart;
  if (
    !isPlainRecord(full) ||
    !isPlainRecord(again) ||
    ownField(full, 'ok') !== true ||
    ownField(again, 'ok') !== true
  ) {
    throw new Error('50k rebuild failed');
  }
  assertSidecarChanged(full, again);

  const report = {
    generated,
    compiler: 'ceg-source-1',
    note: 'compileMs includes lint, evidence resolution, id derivation, and canonical sidecar serialization. Rebuild is a full compile. Incremental compilation is not implemented.',
    rows,
    rebuild50k: {
      fullCompileMs: Number(fullMs.toFixed(3)),
      oneRelationFullRebuildMs: Number(againMs.toFixed(3)),
      semanticRootChanged:
        ownField(full, 'semanticRoot') !== ownField(again, 'semanticRoot'),
    },
  };

  if (shouldWrite) {
    const writtenPath = writeReportAtomic(outPath, report);
    log(writtenPath);
  }
  return report;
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
  runCegBenchmark();
}
