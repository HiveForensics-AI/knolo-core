/**
 * Synthetic checks for the frozen compiler. These sentences are not the benchmark.
 */

import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { types as NODE_UTIL_TYPES } from 'node:util';
import { compileDocuments } from './compile.mjs';
import { activate } from './activate.mjs';
import { semanticArtifactRoot } from './canonicalize.mjs';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const BANS = Object.freeze([
  'non-terminable',
  'irrevocable',
  'grandfathered',
  'cutoff',
  'minimum annual',
  'counterQuery',
  'qualifierQuery',
  'master subscription',
  'twelve-month',
  'kar-theory/fixtures',
]);
const COMPILER_FILES = Object.freeze([
  'lexicon.mjs',
  'compile.mjs',
  'activate.mjs',
  'canonicalize.mjs',
  's2.mjs',
]);
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const NON_EXOTIC_CACHE = new WeakSet();
const REGISTRY_TOKEN = {};

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINAL_REG_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const DOM_EXCEPTION_NAME_GET =
  typeof DOMException === 'function'
    ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
    : undefined;
const ABORT_CONTROLLER_SIGNAL_GET =
  typeof AbortController === 'function'
    ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')?.get
    : undefined;
const ABORT_SIGNAL_ABORTED_GET =
  typeof AbortSignal === 'function'
    ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
    : undefined;
const EVENT_TYPE_GET =
  typeof Event === 'function'
    ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
    : undefined;
const READABLE_STREAM_LOCKED_GET =
  typeof ReadableStream === 'function'
    ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
    : undefined;
const WRITABLE_STREAM_LOCKED_GET =
  typeof WritableStream === 'function'
    ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
    : undefined;
const TRANSFORM_STREAM_READABLE_GET =
  typeof TransformStream === 'function'
    ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
        ?.get
    : undefined;
const BLOB_SIZE_GET =
  typeof Blob === 'function'
    ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
    : undefined;
const TEXT_ENCODER_ENCODING_GET =
  typeof TextEncoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
    : undefined;
const TEXT_DECODER_ENCODING_GET =
  typeof TextDecoder === 'function'
    ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
    : undefined;
const ARRAY_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const STRING_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next;
  } catch {
    return undefined;
  }
})();
const REGEXP_ITER_NEXT = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF('a'.matchAll(/a/g))?.next;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return OBJ_GET_PROTOTYPE_OF((function* () {})())?.return;
  } catch {
    return undefined;
  }
})();

const INTL_BRAND_PROBES = (() => {
  const probes = [];
  if (typeof Intl !== 'object' || Intl === null) return Object.freeze(probes);
  for (const name of [
    'DateTimeFormat',
    'NumberFormat',
    'Collator',
    'PluralRules',
    'RelativeTimeFormat',
    'ListFormat',
    'Segmenter',
    'DisplayNames',
  ]) {
    const fn = Intl[name]?.prototype?.resolvedOptions;
    if (typeof fn === 'function') probes.push(fn);
  }
  if (typeof Intl.Locale === 'function') {
    const baseNameGet = Object.getOwnPropertyDescriptor(
      Intl.Locale.prototype,
      'baseName'
    )?.get;
    if (typeof baseNameGet === 'function') probes.push(baseNameGet);
  }
  return Object.freeze(probes);
})();

const PRIVATE_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  for (const make of [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof Event === 'function' ? new Event('x') : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : null,
    () => (typeof Response === 'function' ? new Response() : null),
  ]) {
    try {
      const sample = make();
      if (!sample || typeof sample !== 'object') continue;
      for (const sym of Object.getOwnPropertySymbols(sample)) {
        if (Symbol.keyFor(sym) === undefined) syms.add(sym);
      }
    } catch {}
  }
  return Object.freeze([...syms]);
})();

const HEADERS_BRAND_GETTERS = (() => {
  const getters = [];
  if (typeof Headers !== 'function') return Object.freeze(getters);
  try {
    const stripped = Object.setPrototypeOf(new Headers(), null);
    const plain = {};
    const nullObj = Object.create(null);
    for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
      const desc = Object.getOwnPropertyDescriptor(Headers.prototype, sym);
      if (typeof desc?.get !== 'function') continue;
      let okStripped = false;
      try {
        desc.get.call(stripped);
        okStripped = true;
      } catch {}
      if (!okStripped) continue;
      let throwsPlain = false;
      try {
        desc.get.call(plain);
      } catch {
        throwsPlain = true;
      }
      let throwsNull = false;
      try {
        desc.get.call(nullObj);
      } catch {
        throwsNull = true;
      }
      if (throwsPlain && throwsNull) getters.push(desc.get);
    }
  } catch {}
  return Object.freeze(getters);
})();

const UTIL_TYPE_CHECKS = Object.freeze(
  [
    'isNativeError',
    'isDate',
    'isRegExp',
    'isMap',
    'isSet',
    'isWeakMap',
    'isWeakSet',
    'isPromise',
    'isAnyArrayBuffer',
    'isArrayBufferView',
    'isArgumentsObject',
    'isBoxedPrimitive',
    'isGeneratorObject',
    'isMapIterator',
    'isSetIterator',
    'isModuleNamespaceObject',
    'isExternal',
    'isCryptoKey',
    'isKeyObject',
  ]
    .map((name) => NODE_UTIL_TYPES?.[name])
    .filter((fn) => typeof fn === 'function')
);

const UNCONDITIONAL_CALL_PROBES = Object.freeze(
  [
    WEAK_REF_DEREF,
    URL_HREF_GET,
    URL_SEARCH_PARAMS_TO_STRING,
    DOM_EXCEPTION_NAME_GET,
    ABORT_CONTROLLER_SIGNAL_GET,
    ABORT_SIGNAL_ABORTED_GET,
    EVENT_TYPE_GET,
    READABLE_STREAM_LOCKED_GET,
    WRITABLE_STREAM_LOCKED_GET,
    TRANSFORM_STREAM_READABLE_GET,
    BLOB_SIZE_GET,
    TEXT_ENCODER_ENCODING_GET,
    TEXT_DECODER_ENCODING_GET,
    ARRAY_ITER_NEXT,
    STRING_ITER_NEXT,
    REGEXP_ITER_NEXT,
    GENERATOR_RETURN,
    ...INTL_BRAND_PROBES,
    ...HEADERS_BRAND_GETTERS,
  ].filter((fn) => typeof fn === 'function')
);

function withSuppressedStackTrace(fn) {
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canAdjust =
    desc !== undefined &&
    HAS_OWN.call(desc, 'value') &&
    HAS_OWN.call(desc, 'writable') &&
    desc.writable === true;
  const previous = canAdjust ? desc.value : undefined;
  if (canAdjust) {
    Error.stackTraceLimit = 0;
  }
  try {
    return fn();
  } finally {
    if (canAdjust) {
      Error.stackTraceLimit = previous;
    }
  }
}

function hasExoticBrand(value) {
  for (let i = 0; i < UTIL_TYPE_CHECKS.length; i += 1) {
    try {
      if (UTIL_TYPE_CHECKS[i](value)) return true;
    } catch {
      return true;
    }
  }
  for (let i = 0; i < PRIVATE_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (HAS_OWN.call(value, PRIVATE_BRAND_SYMBOLS[i])) return true;
    } catch {
      return true;
    }
  }
  return withSuppressedStackTrace(() => {
    for (let i = 0; i < UNCONDITIONAL_CALL_PROBES.length; i += 1) {
      try {
        UNCONDITIONAL_CALL_PROBES[i].call(value);
        return true;
      } catch {}
    }
    if (FINAL_REG_UNREGISTER !== undefined) {
      try {
        FINAL_REG_UNREGISTER.call(value, REGISTRY_TOKEN);
        return true;
      } catch {}
    }
    return false;
  });
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  let canCache = false;
  try {
    canCache =
      typeof NODE_UTIL_TYPES?.isProxy === 'function' &&
      !NODE_UTIL_TYPES.isProxy(value);
  } catch {
    return false;
  }
  if (canCache && NON_EXOTIC_CACHE.has(value)) return true;
  if (hasExoticBrand(value)) return false;
  if (canCache) NON_EXOTIC_CACHE.add(value);
  return true;
}

function assertTokenizerSample(sample) {
  let isArr;
  try {
    isArr = ARRAY_IS_ARRAY(sample);
  } catch {
    throw new TypeError('tokenize must return an array of token objects');
  }
  if (!isArr) {
    throw new TypeError('tokenize must return an array of token objects');
  }
  let len;
  try {
    len = sample.length;
  } catch {
    throw new TypeError('tokenize returned an unreadable array length');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError('tokenize returned an invalid array length');
  }
  for (let i = 0; i < len; i += 1) {
    let hasIndex;
    try {
      hasIndex = HAS_OWN.call(sample, i);
    } catch {
      throw new TypeError(`tokenize returned unreadable element at index ${i}`);
    }
    if (!hasIndex) {
      throw new TypeError(`tokenize returned a sparse array at index ${i}`);
    }
    const token = sample[i];
    if (!isPlainRecord(token)) {
      throw new TypeError(`tokenize returned invalid token at index ${i}`);
    }
    let hasTerm;
    try {
      hasTerm = HAS_OWN.call(token, 'term');
    } catch {
      throw new TypeError(`tokenize returned invalid token at index ${i}`);
    }
    const term = hasTerm ? token.term : undefined;
    if (typeof term !== 'string') {
      throw new TypeError(`tokenize returned invalid token at index ${i}`);
    }
  }
  let endLen;
  try {
    endLen = sample.length;
  } catch {
    throw new TypeError('tokenize result mutated during validation');
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError('tokenize result mutated during validation');
  }
}

export function defaultDistDir(env = process.env) {
  if (env !== undefined && env !== null && typeof env !== 'object') {
    throw new TypeError('env must be an object when provided');
  }
  let raw;
  if (env !== undefined && env !== null) {
    let hasDist;
    try {
      hasDist = HAS_OWN.call(env, 'KNOLO_DIST');
      raw = hasDist ? env.KNOLO_DIST : undefined;
    } catch {
      throw new TypeError('env.KNOLO_DIST is unreadable');
    }
  }
  if (raw !== undefined && raw !== null) {
    if (typeof raw !== 'string') {
      throw new TypeError('KNOLO_DIST must be a string when set');
    }
    if (raw.includes('\0')) {
      throw new RangeError('KNOLO_DIST must not contain NUL bytes');
    }
  }
  const configured =
    typeof raw === 'string' && raw.trim().length > 0
      ? raw
      : path.join(tmpdir(), 'knolo-kar-dist');
  return path.resolve(configured);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertTokenizer(tokenize) {
  if (typeof tokenize !== 'function') {
    throw new TypeError('tokenize must be a function');
  }
  assertTokenizerSample(tokenize('cancel license'));
}

export async function selfTestSemantics(tokenize) {
  assertTokenizer(tokenize);
  for (const file of COMPILER_FILES) {
    const source = UTF8_FATAL.decode(readFileSync(path.join(MODULE_DIR, file)));
    const hits = BANS.filter((term) => source.includes(term));
    assert(
      hits.length === 0,
      `${file} contains withheld material: ${hits.join(', ')}`
    );
  }
  const docs = [
    {
      id: 'd1',
      heading: 'License note',
      text: 'The holder may cancel the license after the cooling period.',
      source: {},
    },
    {
      id: 'd2',
      heading: 'Season note',
      text: 'The patronage is non-revocable for the prepaid season.',
      source: {},
    },
    {
      id: 'd3',
      heading: 'Seal note',
      text: 'Cancellation is allowed except when the seal is present.',
      source: {},
    },
    {
      id: 'd4',
      heading: 'Inspection note',
      text: 'Closure is effective after the inspection and supersedes the prior note.',
      source: { validFrom: '2024-01-01' },
    },
    {
      id: 'd5',
      heading: 'Storm note',
      text: 'The gantry must not travel during a storm warning.',
      source: {},
    },
  ];
  const first = compileDocuments(docs, tokenize);
  const second = compileDocuments(docs, tokenize);
  const rootA = semanticArtifactRoot(first);
  const rootB = semanticArtifactRoot(second);
  assert(
    rootA.root === rootB.root,
    'Canonical root changed between identical compiles'
  );
  assert(
    rootA.canonical === rootB.canonical,
    'Canonical bytes changed between identical compiles'
  );
  const full = activate(
    'can the holder cancel the license',
    first,
    tokenize,
    {}
  );
  assert(
    full.frontiers.opposition.includes('d2'),
    `Alias path missed the prohibition: ${full.frontiers.opposition.join(',')}`
  );
  assert(
    full.frontiers.qualifier.includes('d3'),
    `Exception path missed the qualifier: ${full.frontiers.qualifier.join(',')}`
  );
  assert(
    full.frontiers.temporal.includes('d4'),
    `Temporal path missed the effective-date note: ${full.frontiers.temporal.join(',')}`
  );
  assert(
    !full.semanticIds.includes('d5'),
    'Unrelated prohibition entered the cancel frontiers'
  );
  const noAlias = activate(
    'can the holder cancel the license',
    first,
    tokenize,
    {
      aliases: false,
    }
  );
  assert(
    noAlias.frontiers.opposition.includes('d2'),
    'Reverse closure missed the prohibition after aliases were removed'
  );
  const directOnly = activate(
    'can the holder cancel the license',
    first,
    tokenize,
    { aliases: false, reverse: false }
  );
  assert(
    !directOnly.frontiers.opposition.includes('d2'),
    'Prohibition remained without aliases and without reverse traversal'
  );
  const unrelated = activate(
    'record the quarterly brine density log',
    first,
    tokenize,
    {}
  );
  assert(
    unrelated.semanticIds.length === 0,
    `Unrelated query activated ${unrelated.semanticIds.join(',')}`
  );
  const noException = activate(
    'can the holder cancel the license',
    first,
    tokenize,
    { exceptions: false }
  );
  assert(
    !noException.frontiers.qualifier.includes('d3'),
    'Exception ablation still returned the qualifier'
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const dist = defaultDistDir();
  const tokenizeModule = await import(
    pathToFileURL(path.join(dist, 'tokenize.js')).href
  );
  await selfTestSemantics(tokenizeModule.tokenize);
  console.log('self-test ok');
}
