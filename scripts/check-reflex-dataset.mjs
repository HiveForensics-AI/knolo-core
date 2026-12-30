import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkDatasetV1,
} from '../packages/reflex/dist/index.js';

const USAGE = 'Usage: node scripts/check-reflex-dataset.mjs <tasks.json>';
const ROOT_ERROR =
  'Benchmark dataset file must contain a JSON array or dataset envelope object.';
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS_CACHE = WeakSet.prototype.has;
const WEAK_SET_ADD_CACHE = WeakSet.prototype.add;
const CLEARED_PLAIN_OBJECTS = new WeakSet();
const WEAK_PROBE_KEY = {};
const NOOP = () => {};

const NODE_UTIL_TYPES = (() => {
  try {
    const direct = globalThis.process?.getBuiltinModule?.('node:util/types');
    if (direct && typeof direct.isDate === 'function') return direct;
    const utilMod = globalThis.process?.getBuiltinModule?.('node:util');
    if (utilMod?.types && typeof utilMod.types.isDate === 'function') {
      return utilMod.types;
    }
  } catch {
    // Non-Node host or restricted runtime
  }
  return undefined;
})();

const HOST_BRAND_CHECK_NAMES = [
  'isNativeError',
  'isDate',
  'isRegExp',
  'isMap',
  'isSet',
  'isWeakMap',
  'isWeakSet',
  'isPromise',
  'isBoxedPrimitive',
  'isAnyArrayBuffer',
  'isArrayBufferView',
  'isArgumentsObject',
  'isGeneratorObject',
  'isMapIterator',
  'isSetIterator',
  'isModuleNamespaceObject',
  'isExternal',
  'isAsyncFunction',
  'isDataView',
  'isTypedArray',
  'isKeyObject',
  'isCryptoKey',
];

const HOST_BRAND_CHECKS = NODE_UTIL_TYPES
  ? HOST_BRAND_CHECK_NAMES.map((name) => NODE_UTIL_TYPES[name]).filter(
      (fn) => typeof fn === 'function'
    )
  : [];
const HOST_IS_PROMISE =
  typeof NODE_UTIL_TYPES?.isPromise === 'function'
    ? NODE_UTIL_TYPES.isPromise
    : undefined;
const HOST_IS_PROXY =
  typeof NODE_UTIL_TYPES?.isProxy === 'function'
    ? NODE_UTIL_TYPES.isProxy
    : undefined;

function getterOf(proto, key) {
  if (!proto) return undefined;
  return Object.getOwnPropertyDescriptor(proto, key)?.get;
}

const ARR_ITER_NEXT = [][Symbol.iterator]().next;
const STR_ITER_NEXT = ''[Symbol.iterator]().next;
const RE_STR_ITER_NEXT = ''.matchAll(/a/g).next;
const MAP_ITER_NEXT = new Map()[Symbol.iterator]().next;
const SET_ITER_NEXT = new Set()[Symbol.iterator]().next;
const GEN_RETURN = (function* () {})().return;

const HOST_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  const factories = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response() : null),
    () =>
      typeof Request === 'function' ? new Request('https://example.com') : null,
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      // Host without this WebIDL constructor
    }
  }
  return [...syms];
})();

const HEADERS_PROTO_SYMBOL_GETTERS = (() => {
  if (typeof Headers !== 'function') return [];
  const getters = [];
  try {
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const fn = Object.getOwnPropertyDescriptor(Headers.prototype, sym)?.get;
      if (typeof fn === 'function') getters.push([fn, []]);
    }
  } catch {
    // Ignore
  }
  return getters;
})();

const ALWAYS_PROBES = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_PROBE_KEY],
  ],
  [typeof URL === 'function' ? getterOf(URL.prototype, 'href') : undefined, []],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortController === 'function'
      ? getterOf(AbortController.prototype, 'signal')
      : undefined,
    [],
  ],
  [
    typeof AbortSignal === 'function'
      ? getterOf(AbortSignal.prototype, 'aborted')
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function' ? getterOf(Blob.prototype, 'size') : undefined,
    [],
  ],
  [
    typeof EventTarget === 'function'
      ? EventTarget.prototype.removeEventListener
      : undefined,
    ['', null],
  ],
  [
    typeof Event === 'function' ? getterOf(Event.prototype, 'type') : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? getterOf(ReadableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof WritableStream === 'function'
      ? getterOf(WritableStream.prototype, 'locked')
      : undefined,
    [],
  ],
  [
    typeof TransformStream === 'function'
      ? getterOf(TransformStream.prototype, 'readable')
      : undefined,
    [],
  ],
  [typeof Headers === 'function' ? Headers.prototype.has : undefined, ['x']],
  ...HEADERS_PROTO_SYMBOL_GETTERS,
  [typeof FormData === 'function' ? FormData.prototype.has : undefined, ['x']],
  [
    typeof Response === 'function'
      ? getterOf(Response.prototype, 'status')
      : undefined,
    [],
  ],
  [
    typeof Request === 'function'
      ? getterOf(Request.prototype, 'url')
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.DateTimeFormat === 'function'
      ? Intl.DateTimeFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.NumberFormat === 'function'
      ? Intl.NumberFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Collator === 'function'
      ? Intl.Collator.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.PluralRules === 'function'
      ? Intl.PluralRules.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.RelativeTimeFormat === 'function'
      ? Intl.RelativeTimeFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.ListFormat === 'function'
      ? Intl.ListFormat.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Segmenter === 'function'
      ? Intl.Segmenter.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.DisplayNames === 'function'
      ? Intl.DisplayNames.prototype.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Locale === 'function'
      ? getterOf(Intl.Locale.prototype, 'baseName')
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? getterOf(TextEncoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? getterOf(TextDecoder.prototype, 'encoding')
      : undefined,
    [],
  ],
  [
    typeof DOMException === 'function'
      ? getterOf(DOMException.prototype, 'name')
      : undefined,
    [],
  ],
  [ARR_ITER_NEXT, []],
  [STR_ITER_NEXT, []],
  [RE_STR_ITER_NEXT, []],
];

const FALLBACK_ITER_PROBES = [
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

const FALLBACK_PROBES = [
  [Date.prototype.valueOf, []],
  [getterOf(RegExp.prototype, 'source'), []],
  [getterOf(Map.prototype, 'size'), []],
  [getterOf(Set.prototype, 'size'), []],
  [getterOf(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getterOf(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [getterOf(DataView.prototype, 'byteLength'), []],
  [PROMISE_THEN, [NOOP, NOOP]],
  [WeakMap.prototype.has, [WEAK_PROBE_KEY]],
  [WeakSet.prototype.has, [WEAK_PROBE_KEY]],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [Symbol.prototype.valueOf, []],
];

function matchesProbeList(value, probes) {
  for (const [fn, args] of probes) {
    if (!fn) continue;
    try {
      Reflect.apply(fn, value, args);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  return false;
}

function withSuppressedStackTrace(fn) {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!desc?.writable) return fn();
  const prev = desc.value;
  Error.stackTraceLimit = 0;
  try {
    return fn();
  } finally {
    Error.stackTraceLimit = prev;
  }
}

function hasExoticBrand(value) {
  const canCache = Boolean(HOST_IS_PROXY && !HOST_IS_PROXY(value));
  if (canCache && WEAK_SET_HAS_CACHE.call(CLEARED_PLAIN_OBJECTS, value)) {
    return false;
  }
  if (HOST_BRAND_CHECKS.length > 0) {
    for (const check of HOST_BRAND_CHECKS) {
      if (check(value)) {
        if (HOST_IS_PROMISE && HOST_IS_PROMISE(value)) {
          try {
            Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
          } catch {
            // Ignore hostile constructor getter
          }
        }
        return true;
      }
    }
  }
  for (const sym of HOST_BRAND_SYMBOLS) {
    if (HAS_OWN.call(value, sym)) return true;
  }
  const matched = withSuppressedStackTrace(() => {
    if (HOST_BRAND_CHECKS.length === 0) {
      if (value instanceof Error) return true;
      if (matchesProbeList(value, FALLBACK_PROBES)) return true;
      if (matchesProbeList(value, FALLBACK_ITER_PROBES)) return true;
    }
    return matchesProbeList(value, ALWAYS_PROBES);
  });
  if (matched) return true;
  if (canCache) {
    WEAK_SET_ADD_CACHE.call(CLEARED_PLAIN_OBJECTS, value);
  }
  return false;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Symbol.toStringTag in value) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function snapshotPlainEnvelope(record) {
  let proto;
  let keys;
  try {
    proto = OBJ_GET_PROTO(record);
    keys = Object.keys(record);
  } catch {
    throw new Error(ROOT_ERROR);
  }
  const out = proto === null ? Object.create(null) : {};
  for (const key of keys) {
    let val;
    try {
      val = record[key];
    } catch {
      throw new Error(ROOT_ERROR);
    }
    Object.defineProperty(out, key, {
      value: val,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

export function checkReflexDatasetInput(parsed) {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(parsed);
  } catch {
    throw new Error(ROOT_ERROR);
  }
  if (!isArr && !isPlainObject(parsed)) {
    throw new Error(ROOT_ERROR);
  }
  const snapped = isArr ? parsed : snapshotPlainEnvelope(parsed);
  const tasks = isArr ? parsed : snapped.tasks;
  if (!isArr) validateReflexBenchmarkDatasetEnvelopeV1(snapped);
  const plan = assignReflexBenchmarkSplitsV1(tasks);
  validateReflexBenchmarkDatasetV1(plan);
  const datasetKind =
    isArr || !HAS_OWN.call(snapped, 'kind') ? null : (snapped.kind ?? null);
  return {
    schema: 'knolo.reflex.production-dataset-check/v1',
    tasks: plan.tasks.length,
    counts: plan.counts,
    taskDigest: plan.taskDigest,
    splitDigest: plan.splitDigest,
    status:
      datasetKind === 'production'
        ? 'eligible'
        : datasetKind === 'synthetic-test'
          ? 'synthetic-test-only'
          : datasetKind === 'public-seed'
            ? 'public-seed-only'
            : 'unclassified-only',
    datasetKind,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (
    args.length !== 1 ||
    !args[0] ||
    !args[0].trim() ||
    args[0].includes('\0') ||
    args[0].startsWith('-')
  ) {
    throw new Error(USAGE);
  }
  const datasetPath = args[0];
  let parsed;
  try {
    parsed = JSON.parse(await fs.readFile(datasetPath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `Benchmark dataset file not found: ${datasetPath}. Supply a real frozen task dataset JSON file.`,
        { cause: error }
      );
    }
    throw error;
  }
  console.log(JSON.stringify(checkReflexDatasetInput(parsed), null, 2));
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
