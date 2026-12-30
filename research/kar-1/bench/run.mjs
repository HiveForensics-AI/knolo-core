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
import { evaluate } from '../dist/index.js';
import { bind, makeGraph, makeImage, makePlan } from '../test/support.mjs';

export const DEFAULT_REPORT_PATH = fileURLToPath(
  new URL('./REPORT.md', import.meta.url)
);
export const DEFAULT_REPEATS = 100;
const EMPTY_CELL = '\u2014';
const FRONTIER_LABELS = Object.freeze(['F_S', 'F_O', 'F_Q', 'F_T', 'F_A']);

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

function snapshotDenseStringArray(value) {
  try {
    if (!Array.isArray(value)) return null;
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    const out = [];
    for (let i = 0; i < len; i += 1) {
      if (!Object.is(value.length, len) || !hasOwn(value, i)) return null;
      const item = value[i];
      if (typeof item !== 'string') return null;
      out.push(item);
    }
    return out;
  } catch {
    return null;
  }
}

function deepStrictEqual(left, right, depth = 0) {
  if (depth > 32) return false;
  if (Object.is(left, right)) return true;
  if (
    left === null ||
    right === null ||
    typeof left !== 'object' ||
    typeof right !== 'object'
  ) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    const len = left.length;
    if (!Object.is(right.length, len)) return false;
    for (let i = 0; i < len; i += 1) {
      if (!hasOwn(left, i) || !hasOwn(right, i)) return false;
      if (!deepStrictEqual(left[i], right[i], depth + 1)) return false;
    }
    return true;
  }
  if (!isPlainRecord(left) || !isPlainRecord(right)) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  for (let i = 0; i < leftKeys.length; i += 1) {
    const key = leftKeys[i];
    if (key !== rightKeys[i]) return false;
    if (!deepStrictEqual(left[key], right[key], depth + 1)) return false;
  }
  return true;
}

function snapshotReplayResult(value) {
  if (!isPlainRecord(value)) return null;
  try {
    const status = ownField(value, 'status');
    if (typeof status !== 'string' || status.length === 0) return null;

    const roots = ownField(value, 'roots');
    if (!isPlainRecord(roots)) return null;
    const karRoot = ownField(roots, 'karRoot');
    if (typeof karRoot !== 'string' || karRoot.length === 0) return null;
    const snappedRoots = Object.create(null);
    for (const key of Object.keys(roots).sort()) {
      snappedRoots[key] = roots[key];
    }

    const evidenceIds = snapshotDenseStringArray(
      ownField(value, 'evidenceIds')
    );
    if (evidenceIds === null) return null;

    const frontiers = ownField(value, 'frontiers');
    if (!isPlainRecord(frontiers)) return null;
    const snappedFrontiers = Object.create(null);
    for (const key of Object.keys(frontiers).sort()) {
      const entries = snapshotDenseStringArray(frontiers[key]);
      if (entries === null) return null;
      snappedFrontiers[key] = entries;
    }

    return {
      status,
      roots: snappedRoots,
      evidenceIds,
      frontiers: snappedFrontiers,
    };
  } catch {
    return null;
  }
}

export function resultsMatchReplay(left, right) {
  try {
    const snappedLeft = snapshotReplayResult(left);
    const snappedRight = snapshotReplayResult(right);
    if (snappedLeft === null || snappedRight === null) return false;
    return deepStrictEqual(snappedLeft, snappedRight);
  } catch {
    return false;
  }
}

export function escapeMarkdownCell(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError('escapeMarkdownCell number must be finite');
    }
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (typeof value !== 'string') {
    throw new TypeError(
      'escapeMarkdownCell requires a string, number, or boolean'
    );
  }
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r\n|\r|\n/g, ' ');
}

export function writeReportAtomic(outPath, content) {
  if (typeof content !== 'string') {
    throw new TypeError('report content must be a string');
  }
  return atomicWriteUtf8(outPath, content);
}

export function formatBenchmarkReport(input) {
  if (!isPlainRecord(input)) {
    throw new TypeError('formatBenchmarkReport input must be a plain object');
  }
  const rawRows = ownField(input, 'rows');
  if (!Array.isArray(rawRows)) {
    throw new TypeError('rows must be a dense array');
  }
  const rowCount = rawRows.length;
  if (
    typeof rowCount !== 'number' ||
    !Number.isSafeInteger(rowCount) ||
    rowCount < 0 ||
    Object.is(rowCount, -0)
  ) {
    throw new TypeError('rows must be a dense array');
  }
  const rows = [];
  for (let i = 0; i < rowCount; i += 1) {
    if (!Object.is(rawRows.length, rowCount) || !hasOwn(rawRows, i)) {
      throw new TypeError('rows must be a dense array');
    }
    const row = rawRows[i];
    if (!isPlainRecord(row)) {
      throw new TypeError('each benchmark row must be a plain object');
    }
    const name = ownField(row, 'name');
    const status = ownField(row, 'status');
    const size = ownField(row, 'size');
    const evidence = ownField(row, 'evidence');
    const frontiers = ownField(row, 'frontiers');
    if (
      typeof name !== 'string' ||
      typeof status !== 'string' ||
      typeof evidence !== 'string' ||
      typeof frontiers !== 'string'
    ) {
      throw new TypeError(
        'benchmark row name, status, evidence, and frontiers must be strings'
      );
    }
    if (
      typeof size !== 'number' ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      Object.is(size, -0)
    ) {
      throw new RangeError('benchmark row size must be a non-negative integer');
    }
    rows.push({ name, status, size, evidence, frontiers });
  }

  const groundedKarRoot = ownField(input, 'groundedKarRoot');
  if (
    typeof groundedKarRoot !== 'string' ||
    groundedKarRoot.length === 0 ||
    /[\r\n\0`]/.test(groundedKarRoot)
  ) {
    throw new TypeError(
      'groundedKarRoot must be a non-empty single-line string without backticks'
    );
  }

  const rawRepeats = ownField(input, 'repeats');
  const repeats = rawRepeats === undefined ? DEFAULT_REPEATS : rawRepeats;
  if (
    typeof repeats !== 'number' ||
    !Number.isSafeInteger(repeats) ||
    repeats < 0 ||
    Object.is(repeats, -0)
  ) {
    throw new RangeError('repeats must be a non-negative safe integer');
  }

  const rawMismatches = ownField(input, 'mismatches');
  const mismatches = rawMismatches === undefined ? 0 : rawMismatches;
  if (
    typeof mismatches !== 'number' ||
    !Number.isSafeInteger(mismatches) ||
    mismatches < 0 ||
    Object.is(mismatches, -0)
  ) {
    throw new RangeError('mismatches must be a non-negative safe integer');
  }
  if (mismatches !== 0) {
    throw new Error(
      `Refusing to emit report with ${mismatches} replay mismatches`
    );
  }

  const satisfied = rows.filter((row) => row.status === 'SATISFIED').length;
  const abstained = rows.filter(
    (row) => row.status === 'UNSATISFIED_EVIDENCE_REQUIREMENTS'
  ).length;
  const lines = [
    '# KAR-1 hand-authored evidence graphs',
    '',
    'This run uses committed graphs only. No compiler, model, or lexical ranker produced the edges. The reference implementation is `research/kar-1`.',
    '',
    `Cases: ${rows.length}. Satisfied: ${satisfied}. Unsatisfied requirements: ${abstained}. Replay mismatches on the grounding case, ${repeats} repeats: ${mismatches}.`,
    '',
    '| Case | Status | \\|S*\\| | Evidence | Non-empty frontiers |',
    '| --- | --- | ---: | --- | --- |',
    ...rows.map(
      (row) =>
        `| ${escapeMarkdownCell(row.name)} | ${escapeMarkdownCell(row.status)} | ${row.size} | ${escapeMarkdownCell(row.evidence)} | ${escapeMarkdownCell(row.frontiers)} |`
    ),
    '',
    'The query `guest cancel room whenever asked` does not contain the node id `lodging`. The plan supplies that grounding. KAR then closes `prohibits` and `permits` from the committed lodging node.',
    '',
    `Grounding certificate: \`${groundedKarRoot}\`.`,
    '',
  ];
  return `${lines.join('\n')}\n`;
}

export function runBenchmark(options = {}) {
  if (!isPlainRecord(options)) {
    throw new TypeError('options must be a plain object');
  }
  const rawRepeats = ownField(options, 'repeats');
  const repeats = rawRepeats === undefined ? DEFAULT_REPEATS : rawRepeats;
  if (
    typeof repeats !== 'number' ||
    !Number.isSafeInteger(repeats) ||
    repeats < 0 ||
    Object.is(repeats, -0)
  ) {
    throw new RangeError('repeats must be a non-negative safe integer');
  }
  const rawEvaluateFn = ownField(options, 'evaluateFn');
  const evaluateFn = rawEvaluateFn === undefined ? evaluate : rawEvaluateFn;
  if (typeof evaluateFn !== 'function') {
    throw new TypeError('evaluateFn must be a function');
  }
  const rawWriteFile = ownField(options, 'writeFile');
  const shouldWriteFile = rawWriteFile === undefined ? true : rawWriteFile;
  if (typeof shouldWriteFile !== 'boolean') {
    throw new TypeError('writeFile must be a boolean');
  }
  const rawWriteStdout = ownField(options, 'writeStdout');
  const shouldWriteStdout =
    rawWriteStdout === undefined ? true : rawWriteStdout;
  if (typeof shouldWriteStdout !== 'boolean') {
    throw new TypeError('writeStdout must be a boolean');
  }
  const rawOutPath = ownField(options, 'outPath');
  const outPath = rawOutPath === undefined ? DEFAULT_REPORT_PATH : rawOutPath;
  if (shouldWriteFile) {
    validateOutPath(outPath);
  }
  const rows = [];

  function run(name, image, graph, query, plan, expect) {
    const result = evaluateFn(image, graph, query, plan);
    const again = evaluateFn(image, graph, query, plan);
    if (!resultsMatchReplay(result, again)) {
      throw new Error(`${name} did not replay`);
    }
    const snapped = snapshotReplayResult(result);
    if (snapped === null) {
      throw new Error(`${name} produced invalid evaluation shape`);
    }
    for (const label of FRONTIER_LABELS) {
      if (!hasOwn(snapped.frontiers, label)) {
        throw new Error(`${name} missing frontier ${label}`);
      }
    }
    if (
      snapped.status !== expect.status ||
      !deepStrictEqual(snapped.evidenceIds, expect.evidenceIds)
    ) {
      throw new Error(
        `${name} produced ${snapped.status} ${snapped.evidenceIds.join(',')} expected ${expect.status} ${expect.evidenceIds.join(',')}`
      );
    }
    rows.push({
      name,
      status: snapped.status,
      size: snapped.evidenceIds.length,
      evidence: snapped.evidenceIds.join(', ') || EMPTY_CELL,
      frontiers:
        FRONTIER_LABELS.filter((label) => snapped.frontiers[label].length > 0)
          .map((label) => `${label}:${snapped.frontiers[label].join('+')}`)
          .join(' ') || EMPTY_CELL,
    });
    return snapped;
  }

  const paired = makeImage([
    {
      id: 'opp',
      text: 'The lodging stays committed through the prepaid season.',
    },
    { id: 'support', text: 'A guest may end the lodging when asked.' },
  ]);
  const pairedGraph = makeGraph(paired.knowledgeRoot, {
    nodes: ['lodging', 'end', 'permission'],
    relations: [
      { id: 'r-end', from: 'lodging', relation: 'prohibits', to: 'end' },
      { id: 'r-allow', from: 'lodging', relation: 'permits', to: 'permission' },
    ],
    bindings: [
      bind('b-end', 'end', 'opp', ['cancel-right']),
      bind('b-allow', 'permission', 'support', ['cancel-right']),
    ],
  });
  const pairedPlan = makePlan({
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: 'lodging', queryTerm: 'room' }],
    },
    frontierMap: { prohibits: 'F_O', permits: 'F_S', qualifies: 'F_Q' },
    requirements: {
      F_S: ['cancel-right'],
      F_O: ['cancel-right'],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '1', F_Q: '0', F_T: '0', F_A: '0' },
  });
  const grounded = run(
    'Supplied grounding room to lodging',
    paired.image,
    pairedGraph,
    'guest cancel room whenever asked',
    pairedPlan,
    { status: 'SATISFIED', evidenceIds: ['opp', 'support'] }
  );

  const duplicate = makeImage([
    { id: 'a-pass', text: 'first permission' },
    { id: 'b-pass', text: 'second permission' },
  ]);
  run(
    'Same mask keeps the smaller evidence id',
    duplicate.image,
    makeGraph(duplicate.knowledgeRoot, {
      nodes: ['lodging', 'a', 'b'],
      relations: [
        { id: 'ra', from: 'lodging', relation: 'permits', to: 'a' },
        { id: 'rb', from: 'lodging', relation: 'permits', to: 'b' },
      ],
      bindings: [
        bind('ba', 'a', 'a-pass', ['cancel-right']),
        bind('bb', 'b', 'b-pass', ['cancel-right']),
      ],
    }),
    'guest cancel room whenever asked',
    makePlan({
      anchor: {
        mode: 'supplied',
        witness: [{ nodeId: 'lodging', queryTerm: 'room' }],
      },
      frontierMap: { permits: 'F_S' },
      requirements: {
        F_S: ['cancel-right'],
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      },
      floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    }),
    { status: 'SATISFIED', evidenceIds: ['a-pass'] }
  );

  run(
    'Missing opposition abstains',
    paired.image,
    makeGraph(paired.knowledgeRoot, {
      nodes: ['lodging', 'permission'],
      relations: [
        {
          id: 'r-allow',
          from: 'lodging',
          relation: 'permits',
          to: 'permission',
        },
      ],
      bindings: [bind('b-allow', 'permission', 'support', ['cancel-right'])],
    }),
    'guest cancel room whenever asked',
    pairedPlan,
    { status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS', evidenceIds: [] }
  );

  const expired = makeImage([
    { id: 'old-opp', text: 'old prohibition' },
    { id: 'support', text: 'current permission' },
  ]);
  run(
    'Expired opposition abstains',
    expired.image,
    makeGraph(expired.knowledgeRoot, {
      nodes: ['lodging', 'end', 'permission'],
      relations: [
        { id: 'r-end', from: 'lodging', relation: 'prohibits', to: 'end' },
        {
          id: 'r-allow',
          from: 'lodging',
          relation: 'permits',
          to: 'permission',
        },
      ],
      bindings: [
        bind('b-end', 'end', 'old-opp', ['cancel-right'], {
          validUntil: '2026-01-01',
        }),
        bind('b-allow', 'permission', 'support', ['cancel-right']),
      ],
    }),
    'guest cancel room whenever asked',
    pairedPlan,
    { status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS', evidenceIds: [] }
  );

  const weak = makeImage([
    { id: 'weak-opp', text: 'low authority prohibition' },
    { id: 'support', text: 'permission' },
  ]);
  run(
    'Authority below the plan minimum abstains',
    weak.image,
    makeGraph(weak.knowledgeRoot, {
      nodes: ['lodging', 'end', 'permission'],
      relations: [
        { id: 'r-end', from: 'lodging', relation: 'prohibits', to: 'end' },
        {
          id: 'r-allow',
          from: 'lodging',
          relation: 'permits',
          to: 'permission',
        },
      ],
      bindings: [
        bind('b-end', 'end', 'weak-opp', ['cancel-right'], { authority: 1 }),
        bind('b-allow', 'permission', 'support', ['cancel-right'], {
          authority: 5,
        }),
      ],
    }),
    'guest cancel room whenever asked',
    makePlan({ ...pairedPlan, minAuthority: 3 }),
    { status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS', evidenceIds: [] }
  );

  const qualified = makeImage([
    { id: 'opp', text: 'prohibition' },
    { id: 'qual', text: 'earlier cohort keeps a different limit' },
    { id: 'support', text: 'permission' },
  ]);
  run(
    'Support, opposition, and qualification',
    qualified.image,
    makeGraph(qualified.knowledgeRoot, {
      nodes: ['lodging', 'end', 'limit', 'permission'],
      relations: [
        { id: 'r-end', from: 'lodging', relation: 'prohibits', to: 'end' },
        { id: 'r-q', from: 'lodging', relation: 'qualifies', to: 'limit' },
        {
          id: 'r-allow',
          from: 'lodging',
          relation: 'permits',
          to: 'permission',
        },
      ],
      bindings: [
        bind('b-end', 'end', 'opp', ['cancel-right']),
        bind('b-q', 'limit', 'qual', ['cohort']),
        bind('b-allow', 'permission', 'support', ['cancel-right']),
      ],
    }),
    'guest cancel room whenever asked',
    makePlan({
      ...pairedPlan,
      requirements: {
        F_S: ['cancel-right'],
        F_O: ['cancel-right'],
        F_Q: ['cohort'],
        F_T: [],
        F_A: [],
      },
      floors: { F_S: '1', F_O: '1', F_Q: '1', F_T: '0', F_A: '0' },
    }),
    { status: 'SATISFIED', evidenceIds: ['opp', 'qual', 'support'] }
  );

  const hop = makeImage([
    { id: 'clause', text: 'the clause forbids cancellation' },
    { id: 'who', text: 'the customer the lodging applies to' },
  ]);
  const hopGraph = makeGraph(hop.knowledgeRoot, {
    nodes: ['lodging', 'customer', 'clause'],
    relations: [
      { id: 'r-who', from: 'lodging', relation: 'applies_to', to: 'customer' },
      { id: 'r-no', from: 'customer', relation: 'contradicts', to: 'clause' },
    ],
    bindings: [
      bind('b-who', 'customer', 'who', ['applicability']),
      bind('b-clause', 'clause', 'clause', ['cancel-right']),
    ],
  });
  const hopPlan = {
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: 'lodging', queryTerm: 'room' }],
    },
    frontierMap: { applies_to: 'F_T', contradicts: 'F_O' },
    requirements: { F_S: [], F_O: ['cancel-right'], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '1', F_Q: '0', F_T: '0', F_A: '0' },
  };
  run(
    'Depth 1 does not take the second hop',
    hop.image,
    hopGraph,
    'guest cancel room whenever asked',
    makePlan({ ...hopPlan, depth: 1 }),
    { status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS', evidenceIds: [] }
  );
  run(
    'Depth 2 takes the contradicting hop',
    hop.image,
    hopGraph,
    'guest cancel room whenever asked',
    makePlan({ ...hopPlan, depth: 2 }),
    { status: 'SATISFIED', evidenceIds: ['clause'] }
  );

  const decoy = makeImage([
    { id: 'decoy', text: 'an unrelated kiln stays fired' },
    { id: 'opp', text: 'lodging prohibition' },
    { id: 'support', text: 'lodging permission' },
  ]);
  run(
    'Unmapped decoy stays outside the frontiers',
    decoy.image,
    makeGraph(decoy.knowledgeRoot, {
      nodes: ['kiln', 'kiln-end', 'lodging', 'end', 'permission'],
      relations: [
        { id: 'r-decoy', from: 'kiln', relation: 'persists', to: 'kiln-end' },
        { id: 'r-end', from: 'lodging', relation: 'prohibits', to: 'end' },
        {
          id: 'r-allow',
          from: 'lodging',
          relation: 'permits',
          to: 'permission',
        },
      ],
      bindings: [
        bind('b-decoy', 'kiln-end', 'decoy', ['cancel-right']),
        bind('b-end', 'end', 'opp', ['cancel-right']),
        bind('b-allow', 'permission', 'support', ['cancel-right']),
      ],
    }),
    'guest cancel room whenever asked',
    pairedPlan,
    { status: 'SATISFIED', evidenceIds: ['opp', 'support'] }
  );

  run(
    'Zero floors are satisfied by the empty set',
    paired.image,
    pairedGraph,
    'guest cancel room whenever asked',
    makePlan({
      ...pairedPlan,
      floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    }),
    { status: 'SATISFIED', evidenceIds: [] }
  );

  let mismatches = 0;
  for (let i = 0; i < repeats; i += 1) {
    const repeated = evaluateFn(
      paired.image,
      pairedGraph,
      'guest cancel room whenever asked',
      pairedPlan
    );
    if (!resultsMatchReplay(repeated, grounded)) mismatches += 1;
  }
  if (mismatches > 0) {
    throw new Error(
      `Grounding case replay produced ${mismatches} mismatches across ${repeats} repeats`
    );
  }

  const report = formatBenchmarkReport({
    rows,
    groundedKarRoot: grounded.roots.karRoot,
    repeats,
    mismatches,
  });
  if (shouldWriteFile) {
    writeReportAtomic(outPath, report);
  }
  if (shouldWriteStdout) {
    process.stdout.write(report);
  }
  return { rows, grounded, mismatches, report };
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
  runBenchmark();
}
