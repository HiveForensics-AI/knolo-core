/**
 * Canned checks for the generalization compiler. This does not call a model
 * and it does not score the benchmark.
 */

import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { types as NODE_UTIL_TYPES } from 'node:util';
import { activate } from './activate.mjs';
import { semanticArtifactRoot } from './canonicalize.mjs';
import {
  artifactFromClaims,
  claimsFromModel,
  cleanAlias,
  sentenceGated,
} from './compile.mjs';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const BANNED = Object.freeze([
  'cancel',
  'terminate',
  'revoke',
  'rescind',
  'berth',
  'reservation',
  'irrevocable',
  'occupied',
  'lexicon.mjs',
  'grandfathered',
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

function readUtf8Fatal(filePath) {
  return UTF8_FATAL.decode(readFileSync(filePath));
}

function assertTokenizer(tokenize) {
  if (typeof tokenize !== 'function') {
    throw new TypeError('tokenize must be a function');
  }
  assertTokenizerSample(tokenize('lantern watch'));
}

export function selfTestGeneralization(tokenize) {
  assertTokenizer(tokenize);
  const source =
    readUtf8Fatal(path.join(MODULE_DIR, 'compile.mjs')) +
    readUtf8Fatal(path.join(MODULE_DIR, 'activate.mjs'));
  for (const banned of BANNED) {
    assert(
      !source.toLowerCase().includes(banned),
      `Compiler contains banned text ${banned}`
    );
  }
  assert(!source.includes('instance.query'), 'Compiler source names a query');
  assert(
    sentenceGated('The lantern stays lit for the whole vigil.'),
    'Persistence sentence was not gated'
  );
  assert(
    sentenceGated(
      'Holders of the lantern from the north intake retain the former limit.'
    ),
    'Qualifier sentence was not gated'
  );
  assert(
    !sentenceGated(
      'Pallet row 0-1 lists barcode crates for outbound lane markers.'
    ),
    'Warehouse filler was gated'
  );
  assert(
    cleanAlias('the thing', tokenize) === null,
    'Generic alias survived cleaning'
  );
  const parsed = claimsFromModel(
    JSON.stringify({
      claims: [
        {
          index: 0,
          entity: 'lantern',
          entityAliases: ['watch', 'a very long invented alias phrase here'],
          action: 'end',
          actionAliases: ['finish', 'thing'],
          relation: 'prohibits',
          polarity: 'negative',
        },
      ],
    }),
    tokenize
  );
  assert(parsed?.length === 1, 'Parser missed a claim');
  assert(
    parsed[0].entityAliases.includes('watch'),
    'Entity paraphrase was dropped'
  );
  assert(
    !parsed[0].entityAliases.some((alias) => alias.split(' ').length > 3),
    'Long alias survived'
  );
  assert(
    !parsed[0].actionAliases.includes('thing'),
    'Generic action alias survived'
  );

  const artifact = artifactFromClaims([
    {
      id: 'c:d1:0:0',
      docId: 'd1',
      entity: 'lantern',
      action: 'end',
      relation: 'prohibits',
      entityAliases: ['lantern', 'watch'],
      actionAliases: ['end', 'finish'],
      surfaceEntity: ['lantern'],
      surfaceAction: ['end'],
    },
    {
      id: 'c:d2:0:0',
      docId: 'd2',
      entity: 'kiln',
      action: 'end',
      relation: 'prohibits',
      entityAliases: ['kiln'],
      actionAliases: ['end', 'finish'],
      surfaceEntity: ['kiln'],
      surfaceAction: ['end'],
    },
    {
      id: 'c:d3:0:0',
      docId: 'd3',
      entity: 'lamp',
      action: 'end',
      relation: 'qualifies',
      entityAliases: ['lamp', 'watch'],
      actionAliases: ['end'],
      surfaceEntity: ['lamp'],
      surfaceAction: ['end'],
    },
    {
      id: 'c:d4:0:0',
      docId: 'd4',
      entity: 'lantern',
      action: 'sleep',
      relation: 'qualifies',
      entityAliases: ['lantern'],
      actionAliases: ['sleep'],
      surfaceEntity: ['lantern'],
      surfaceAction: ['sleep'],
    },
  ]);
  const dual = activate('holder end watch', artifact, tokenize, {});
  assert(
    dual.frontiers.opposition.includes('d1'),
    'Dual anchor missed the paraphrased prohibition'
  );
  assert(
    !dual.frontiers.opposition.includes('d2'),
    'Dual anchor included an unrelated prohibition'
  );
  assert(
    dual.frontiers.qualifier.includes('d3'),
    'Dual anchor missed the paraphrased qualifier'
  );
  assert(
    !dual.frontiers.qualifier.includes('d4'),
    'Dual anchor included a claim that missed the query'
  );
  const stemmed = activate('holder ended watch', artifact, tokenize, {});
  assert(
    !stemmed.frontiers.opposition.includes('d1'),
    'Unstemmed query matched a different inflection'
  );
  const unrelated = activate(
    'record the quarterly brine density log',
    artifact,
    tokenize,
    {}
  );
  assert(
    unrelated.frontiers.opposition.length === 0 &&
      unrelated.frontiers.qualifier.length === 0,
    'Unrelated query activated a frontier'
  );
  const actionOnly = activate('holder end watch', artifact, tokenize, {
    mode: 'action-only',
  });
  assert(
    actionOnly.frontiers.opposition.includes('d2'),
    'Action-only mode failed to show the over-broad path'
  );
  const surface = activate('holder end watch', artifact, tokenize, {
    paraphrases: false,
  });
  assert(
    !surface.frontiers.opposition.includes('d1'),
    'Surface-only mode used a paraphrase'
  );
  const siblings = activate('holder end watch', artifact, tokenize, {
    mode: 'siblings',
  });
  assert(
    siblings.frontiers.opposition.includes('d1') &&
      siblings.frontiers.qualifier.includes('d4'),
    'Sibling mode missed a shared-concept claim'
  );
  const first = semanticArtifactRoot(artifact);
  const second = semanticArtifactRoot(JSON.parse(first.canonical));
  assert(first.root === second.root, 'Canonical root changed across a reload');
}

const invoked =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const dist = defaultDistDir();
  const tokenize = (
    await import(pathToFileURL(path.join(dist, 'tokenize.js')).href)
  ).tokenize;
  selfTestGeneralization(tokenize);
  process.stdout.write('self-test ok\n');
}
