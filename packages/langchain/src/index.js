import {
  mountKnowledgeImageV5,
  query,
  queryKnowledgeImageV5,
} from '@knolo/core';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const BOOL_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const MAP_ITER_NEXT = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const SET_ITER_NEXT = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const GEN_RETURN = OBJ_GET_PROTO((function* () {})()).return;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = () => {};

function getNodeUtilTypes() {
  try {
    const proc = globalThis.process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util');
      if (mod && mod.types && typeof mod.types.isNativeError === 'function') {
        return mod.types;
      }
    }
  } catch {
    // Pure-JS fallback for Node 20 or non-Node runtimes.
  }
  return undefined;
}

const NODE_UTIL_TYPES = getNodeUtilTypes();

const WELL_KNOWN_SYMBOLS = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => Symbol[key])
    .filter((entry) => typeof entry === 'symbol')
);

const DOM_EXCEPTION_GETTER = (() => {
  if (typeof DOMException !== 'function') return undefined;
  let sampleNull;
  let sampleObj;
  try {
    sampleNull = Object.setPrototypeOf(new DOMException(''), null);
    sampleObj = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const proto = DOMException.prototype;
  for (const key of ['name', 'message', 'code']) {
    const getter = Object.getOwnPropertyDescriptor(proto, key)?.get;
    if (typeof getter !== 'function') continue;
    let rejectsPlain = false;
    try {
      REFLECT_APPLY(getter, {}, []);
    } catch {
      rejectsPlain = true;
    }
    if (!rejectsPlain) continue;
    let rejectsPlainFields = false;
    try {
      REFLECT_APPLY(getter, { name: 'x', message: 'y', code: 1 }, []);
    } catch {
      rejectsPlainFields = true;
    }
    if (!rejectsPlainFields) continue;
    try {
      REFLECT_APPLY(getter, sampleNull, []);
      REFLECT_APPLY(getter, sampleObj, []);
      return getter;
    } catch {
      // try next DOMException getter
    }
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => Symbol.keyFor(sym) === undefined && !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function protoGetter(ctorName, prop) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

const EXTRA_BRAND_PROBES = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URL_SEARCH_PARAMS_HAS, ['']],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
  [DOM_EXCEPTION_GETTER, []],
];

const SYMBOL_WEB_BRAND_PROBES = [
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [protoGetter('ReadableStream', 'locked'), []],
];

const FALLBACK_BRAND_PROBES = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [SENTINEL_OBJ]],
  [WEAK_SET_HAS, [SENTINEL_OBJ]],
  [REGEXP_SOURCE_GET, []],
  [ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [DATA_VIEW_BYTE_LENGTH_GET, []],
  [BOOL_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [STRING_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
  [MAP_ITER_NEXT, []],
  [SET_ITER_NEXT, []],
  [GEN_RETURN, []],
];

function suppressRejectedPromise(value) {
  try {
    const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
  } catch {
    /* ignore hostile constructor */
  }
}

function hasExoticBrand(value) {
  if (typeof DOMException === 'function' && value === DOMException.prototype) {
    return true;
  }
  try {
    if (NODE_UTIL_TYPES) {
      if (NODE_UTIL_TYPES.isPromise(value)) {
        suppressRejectedPromise(value);
        return true;
      }
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isDate(value) ||
        NODE_UTIL_TYPES.isRegExp(value) ||
        NODE_UTIL_TYPES.isMap(value) ||
        NODE_UTIL_TYPES.isSet(value) ||
        NODE_UTIL_TYPES.isWeakMap(value) ||
        NODE_UTIL_TYPES.isWeakSet(value) ||
        NODE_UTIL_TYPES.isMapIterator(value) ||
        NODE_UTIL_TYPES.isSetIterator(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer(value) ||
        NODE_UTIL_TYPES.isArrayBufferView(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
        NODE_UTIL_TYPES.isArgumentsObject(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
        NODE_UTIL_TYPES.isGeneratorObject(value) ||
        NODE_UTIL_TYPES.isExternal(value)
      ) {
        return true;
      }
    } else if (ArrayBuffer.isView(value)) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (!NODE_UTIL_TYPES) {
    try {
      const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      if (derived && typeof derived.catch === 'function') {
        derived.catch(NOOP);
      }
      return true;
    } catch {
      /* not a Promise */
    }
    for (const [probe, args] of FALLBACK_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  let hasOwnSymbols = false;
  try {
    hasOwnSymbols = Object.getOwnPropertySymbols(value).length > 0;
  } catch {
    return true;
  }
  if (hasOwnSymbols) {
    if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
      try {
        for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
          if (REFLECT_APPLY(HAS_OWN, value, [sym])) return true;
        }
      } catch {
        return true;
      }
    }
    for (const [probe, args] of SYMBOL_WEB_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isRecordSafe(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function readOwnSafe(record, key, label) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new TypeError(`${label} could not be read.`);
  }
}

function hasLoneSurrogate(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function validateOptionalPath(value, name) {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    hasLoneSurrogate(value)
  ) {
    throw new TypeError(
      `KnoLoRetriever ${name} must be a non-empty valid string.`
    );
  }
  return value;
}

function validateQueryText(queryText) {
  if (typeof queryText !== 'string') {
    throw new TypeError('KnoLoRetriever queryText must be a string.');
  }
  if (queryText.includes('\0') || hasLoneSurrogate(queryText)) {
    throw new TypeError(
      'KnoLoRetriever queryText must not contain NUL bytes or lone UTF-16 surrogates.'
    );
  }
  return queryText;
}

function assertNoMixedSources(pack, packPath, image, imagePath) {
  const hasV4 = pack !== undefined || packPath !== undefined;
  const hasV5 = image !== undefined || imagePath !== undefined;
  if (hasV4 && hasV5) {
    throw new Error(
      'KnoLoRetriever cannot combine V4 pack/packPath with V5 image/imagePath.'
    );
  }
}

export class Document {
  constructor(fields) {
    if (!isRecordSafe(fields)) {
      throw new TypeError('Document fields must be an object.');
    }
    const pageContent = readOwnSafe(fields, 'pageContent', 'Document fields');
    if (typeof pageContent !== 'string') {
      throw new TypeError('Document requires a string pageContent.');
    }
    const rawMetadata = readOwnSafe(fields, 'metadata', 'Document fields');
    let metadata;
    if (rawMetadata === undefined) {
      metadata = {};
    } else {
      if (!isRecordSafe(rawMetadata)) {
        throw new TypeError('Document metadata must be an object.');
      }
      metadata = rawMetadata;
    }
    this.pageContent = pageContent;
    this.metadata = metadata;
  }
}

export class KnoLoRetriever {
  constructor(options = {}) {
    if (!isRecordSafe(options)) {
      throw new TypeError('KnoLoRetriever options must be an object.');
    }
    const packPath = validateOptionalPath(
      readOwnSafe(options, 'packPath', 'KnoLoRetriever options'),
      'packPath'
    );
    const pack = readOwnSafe(options, 'pack', 'KnoLoRetriever options');
    const imagePath = validateOptionalPath(
      readOwnSafe(options, 'imagePath', 'KnoLoRetriever options'),
      'imagePath'
    );
    const image = readOwnSafe(options, 'image', 'KnoLoRetriever options');
    const rawTopK = readOwnSafe(options, 'topK', 'KnoLoRetriever options');
    const topK = rawTopK === undefined ? 5 : rawTopK;

    assertNoMixedSources(pack, packPath, image, imagePath);

    this.packPath = packPath;
    this.pack = pack;
    this.imagePath = imagePath;
    this.image = image;
    this.topK = validateTopK(topK);
    this._packPromise = null;
    this._imagePromise = null;
  }

  async _getPack() {
    if (this.pack) return this.pack;
    if (!this._packPromise) {
      if (this.packPath === undefined) {
        throw new Error('KnoLoRetriever requires either pack or packPath.');
      }
      const packPath = validateOptionalPath(this.packPath, 'packPath');
      this._packPromise = import('@knolo/core/node')
        .then(({ mountPack }) => mountPack({ src: packPath }))
        .catch((error) => {
          this._packPromise = null;
          throw error;
        });
    }
    this.pack = await this._packPromise;
    return this.pack;
  }

  async _getImage() {
    if (this.image) return this.image;
    if (!this._imagePromise) {
      if (this.imagePath === undefined) {
        throw new Error('KnoLoRetriever requires either image or imagePath.');
      }
      const imagePath = validateOptionalPath(this.imagePath, 'imagePath');
      this._imagePromise = import('node:fs/promises')
        .then(({ readFile }) => readFile(imagePath))
        .then((bytes) => mountKnowledgeImageV5(bytes))
        .catch((error) => {
          this._imagePromise = null;
          throw error;
        });
    }
    this.image = await this._imagePromise;
    return this.image;
  }

  async getRelevantDocuments(queryText) {
    const topK = validateTopK(this.topK);
    const safeQuery = validateQueryText(queryText);
    assertNoMixedSources(this.pack, this.packPath, this.image, this.imagePath);
    if (!safeQuery.trim()) return [];
    if (this.image || this.imagePath) return this._getV5Documents(safeQuery);
    const pack = await this._getPack();
    const hits = query(pack, safeQuery, { topK });
    return hits.map(
      (hit) =>
        new Document({
          pageContent: hit.text,
          metadata: {
            score: hit.score,
            source: hit.source ?? null,
            namespace: hit.namespace ?? null,
            id: hit.blockId,
          },
        })
    );
  }

  async _getV5Documents(queryText) {
    const topK = validateTopK(this.topK);
    const safeQuery = validateQueryText(queryText);
    if (!safeQuery.trim()) return [];
    const image = await this._getImage();
    const result = queryKnowledgeImageV5(
      image,
      `FROM * SEARCH "${escapeEqlString(safeQuery)}" LIMIT ${Math.min(topK, 1000)}`
    );
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const objects = new Map(image.objects.map((object) => [object.id, object]));
    return result.hits.map((hit) => {
      const object = objects.get(hit.objectId);
      return new Document({
        pageContent: object ? decoder.decode(object.bytes) : '',
        metadata: {
          id: hit.objectId,
          kind: hit.kind,
          score: 1,
          source: null,
          namespace: null,
          compatibility: 'knowledge-image-v5',
          v5Query: {
            version: result.version,
            stateRoot: result.stateRoot,
            planRoot: result.planRoot,
            resultRoot: result.resultRoot,
          },
        },
      });
    });
  }
}

function validateTopK(topK) {
  if (
    typeof topK !== 'number' ||
    Object.is(topK, -0) ||
    !Number.isSafeInteger(topK) ||
    topK < 1
  ) {
    throw new RangeError(
      'KnoLoRetriever topK must be a positive safe integer.'
    );
  }
  return topK;
}

function escapeEqlString(value) {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\r', ' ')
    .replaceAll('\n', ' ')
    .replaceAll('\t', ' ')
    .replaceAll('\u2028', ' ')
    .replaceAll('\u2029', ' ');
}
