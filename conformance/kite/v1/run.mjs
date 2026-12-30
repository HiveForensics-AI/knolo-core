/**
 * KITE conformance vectors.
 *
 *   node conformance/kite/v1/run.mjs
 *   KITE_V1_ACCEPT=1 node conformance/kite/v1/run.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { types as UTIL_TYPES } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../../packages/core/dist/index.js';
import {
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../../../packages/core/dist/kite/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const expectedPath = path.join(here, 'expected.json');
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

const REQUIRED_KITE_CASE_IDS = Object.freeze([
  'undetermined',
  'explicit-refute',
  'warranted',
  'conflict',
  'bound',
]);

export function validateKiteExpected(expected) {
  if (!isPlainRecord(expected)) {
    throw new TypeError('kite expected.json must be a plain object');
  }
  const snapped = snapshotJsonTree(expected);
  const format = snapped.format;
  if (format !== 'kite-conformance-v1') {
    throw new Error(
      `unexpected kite conformance format: ${typeof format === 'string' ? format : typeof format}`
    );
  }
  const entries = snapped.cases;
  if (!ARRAY_IS_ARRAY(entries) || entries.length === 0) {
    throw new Error('kite expected.json must contain a non-empty cases array');
  }
  const seenIds = new Set();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const id = isPlainRecord(entry) ? entry.id : undefined;
    if (typeof id !== 'string' || id.length === 0) {
      throw new Error(
        `expected.cases[${i}] must be a plain object with a non-empty string id`
      );
    }
    if (seenIds.has(id)) throw new Error(`duplicate kite case id: ${id}`);
    seenIds.add(id);
  }
  for (const requiredId of REQUIRED_KITE_CASE_IDS) {
    if (!seenIds.has(requiredId)) {
      throw new Error(`missing required kite case id: ${requiredId}`);
    }
  }
  return snapped;
}
const contract = {
  format: 'knolo-kite-contract-1',
  question: 'Can contractor A access production?',
  obligations: [
    { id: 'policy', kind: 'authority', term: 'security policy' },
    { id: 'exception', kind: 'qualification', term: 'contractor exception' },
    { id: 'approval', kind: 'evidence', term: 'contractor approval' },
  ],
};
const rules = {
  format: 'knolo-kite-rules-1',
  proposition: 'contractor access',
  support: ['exception'],
  oppose: ['policy'],
  require: ['approval'],
  conflicts: [{ left: 'exception', right: 'policy' }],
  completeness: [
    { id: 'register', collection: 'approvals', obligationId: 'approval' },
  ],
};
const signed = {
  format: 'knolo-kite-completeness-1',
  declarations: [{ id: 'register', collection: 'approvals', signed: true }],
};
const unsigned = { format: 'knolo-kite-completeness-1', declarations: [] };

function image(chunks) {
  return createKnowledgeImageV5({
    actor: 'kite-conformance',
    sequence: 1,
    objects: chunks.map((chunk) => ({
      kind: 'chunk',
      bytes: Buffer.from(`${chunk.text}\n`),
      meta: { source: chunk.source },
    })),
  });
}

async function runCase(id, chunks, completeness, extra = {}) {
  const packed = image(chunks);
  const session = createKiteSession({
    image: packed.bytes,
    contract,
    rules,
    completeness,
    ...(extra.changes ? { changes: extra.changes } : {}),
    ...(extra.bounds ? { bounds: extra.bounds } : {}),
  });
  const result = await evaluateKiteSession(session, { asOf: '2026-11-10' });
  const again = await evaluateKiteSession(session, { asOf: '2026-11-10' });
  assert.deepEqual(again, result, `${id} was not reproducible`);
  if (result.certificate) {
    const verified = await verifyKiteCertificate({
      image: packed.bytes,
      contract,
      rules,
      completeness,
      ...(extra.changes ? { changes: extra.changes } : {}),
      ...(extra.bounds ? { bounds: extra.bounds } : {}),
      asOf: '2026-11-10',
      certificate: result.certificate,
    });
    assert.equal(verified.ok, true, id);
    const tampered = {
      ...result.certificate,
      verdict:
        result.verdict === 'WARRANTED_IN_SCOPE'
          ? 'REFUTED_IN_SCOPE'
          : 'WARRANTED_IN_SCOPE',
    };
    const rejected = await verifyKiteCertificate({
      image: packed.bytes,
      contract,
      rules,
      completeness,
      ...(extra.changes ? { changes: extra.changes } : {}),
      ...(extra.bounds ? { bounds: extra.bounds } : {}),
      asOf: '2026-11-10',
      certificate: tampered,
    });
    assert.equal(rejected.ok, false, id);
  }
  return {
    id,
    verdict: result.verdict,
    invarianceRoot: result.certificate
      ? result.certificate.invarianceRoot
      : null,
    unmet: result.unmet.map((item) => item.id),
  };
}

const policy = {
  text: 'The security policy forbids contractor access.',
  source: 'policy.md',
};
const exception = {
  text: 'The contractor exception allows restricted access.',
  source: 'exception.md',
};
const approval = {
  text: 'Contractor approval is recorded for A.',
  source: 'approval.md',
};

export async function runKiteConformance(options) {
  const accept = readAcceptOption(options, process.env.KITE_V1_ACCEPT === '1');
  const actual = {
    format: 'kite-conformance-v1',
    cases: [
      await runCase('undetermined', [policy, exception], unsigned),
      await runCase('explicit-refute', [policy], unsigned),
      await runCase('warranted', [exception, approval], signed),
      await runCase('conflict', [policy, exception, approval], signed),
      await runCase('bound', [policy], unsigned, {
        changes: {
          format: 'knolo-kite-changes-1',
          changes: [
            { id: 'add-approval', kind: 'amend', obligationId: 'approval' },
            { id: 'drop-policy', kind: 'retract', obligationId: 'policy' },
          ],
        },
        bounds: { maxVariants: 1 },
      }),
    ],
  };

  assert.equal(actual.cases[0].verdict, 'UNDERDETERMINED');
  assert.deepEqual(actual.cases[0].unmet, ['approval']);
  assert.equal(actual.cases[1].verdict, 'REFUTED_IN_SCOPE');
  assert.equal(actual.cases[2].verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(actual.cases[3].verdict, 'CONFLICTED');
  assert.equal(actual.cases[4].verdict, 'BOUND_EXCEEDED');
  assert.equal(actual.cases[4].invarianceRoot, null);
  assert.equal(
    actual.cases.filter((item) => item.verdict === 'WARRANTED_IN_SCOPE').length,
    1
  );

  if (accept) {
    writeFileSync(expectedPath, `${JSON.stringify(actual, null, 2)}\n`);
    return { accepted: true, actual };
  }
  const expected = validateKiteExpected(
    JSON.parse(UTF8_FATAL.decode(readFileSync(expectedPath)))
  );
  assert.deepEqual(actual, expected);
  return { accepted: false, actual };
}

if (isDirectEntrypoint()) {
  runKiteConformance()
    .then(({ accepted }) => {
      if (accepted) console.log(`Wrote ${expectedPath}`);
      else console.log('KITE conformance vectors match.');
    })
    .catch((error) => {
      console.error(error?.message ?? error);
      process.exit(1);
    });
}
