import {
  mountKnowledgeImageV5,
  query,
  queryKnowledgeImageV5,
} from '@knolo/core';

const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const NODE_UTIL_TYPES = (() => {
  try {
    const getBuiltin = globalThis.process?.getBuiltinModule;
    if (typeof getBuiltin === 'function') {
      return getBuiltin('node:util')?.types;
    }
  } catch {
    /* ignore non-Node runtimes */
  }
  return undefined;
})();
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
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
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ARRAY_ITER_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next
    : undefined;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = () => {};

function protoGetter(ctorName, prop) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
  return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
}

const FALLBACK_BRAND_PROBES = [
  [DATE_GET_TIME, []],
  [REGEXP_SOURCE_GET, []],
  [MAP_SIZE_GET, []],
  [SET_SIZE_GET, []],
  [WEAK_MAP_HAS, [SENTINEL_OBJ]],
  [WEAK_SET_HAS, [SENTINEL_OBJ]],
  [ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET, []],
  [DATA_VIEW_BYTE_LENGTH_GET, []],
  [BOXED_BOOLEAN_VALUE_OF, []],
  [BOXED_NUMBER_VALUE_OF, []],
  [BOXED_STRING_VALUE_OF, []],
  [BOXED_BIGINT_VALUE_OF, []],
  [BOXED_SYMBOL_VALUE_OF, []],
];

const EXTRA_BRAND_PROBES = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasExoticBuiltinBrand(value) {
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError(value) ||
        NODE_UTIL_TYPES.isPromise(value) ||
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
    } catch {
      return true;
    }
  } else {
    try {
      if (value instanceof Error) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_GET) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_GET, value, []) !== undefined) {
          return true;
        }
      } catch {
        /* not a TypedArray */
      }
    }
    try {
      REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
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

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new TypeError(`KnoLoRetriever option "${key}" could not be read.`);
  }
}

function validateOptionalPath(value, name) {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    LONE_SURROGATE.test(value)
  ) {
    throw new TypeError(
      `KnoLoRetriever ${name} must be a non-empty valid string.`
    );
  }
  return value;
}

function validateQueryText(queryText) {
  if (typeof queryText !== 'string') {
    throw new TypeError('KnoLoRetriever query must be a string.');
  }
  if (queryText.includes('\0') || LONE_SURROGATE.test(queryText)) {
    throw new TypeError(
      'KnoLoRetriever query must not contain NUL bytes or lone UTF-16 surrogates.'
    );
  }
  return queryText;
}

export class KnoLoRetriever {
  constructor(options = {}) {
    if (!isPlainRecord(options)) {
      throw new TypeError('KnoLoRetriever options must be a plain object.');
    }
    this.packPath = validateOptionalPath(
      ownProp(options, 'packPath'),
      'packPath'
    );
    this.pack = ownProp(options, 'pack');
    this.imagePath = validateOptionalPath(
      ownProp(options, 'imagePath'),
      'imagePath'
    );
    this.image = ownProp(options, 'image');
    const rawTopK = ownProp(options, 'topK');
    this.topK = validateTopK(rawTopK === undefined ? 5 : rawTopK);
    this._packPromise = null;
    this._imagePromise = null;
  }

  async _getPack() {
    if (this.pack) return this.pack;
    if (!this._packPromise) {
      if (!this.packPath) {
        throw new Error('KnoLoRetriever requires either pack or packPath.');
      }
      this._packPromise = import('@knolo/core/node')
        .then(({ mountPack }) => mountPack({ src: this.packPath }))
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
      if (!this.imagePath) {
        throw new Error('KnoLoRetriever requires either image or imagePath.');
      }
      this._imagePromise = import('node:fs/promises')
        .then(({ readFile }) => readFile(this.imagePath))
        .then((bytes) => mountKnowledgeImageV5(bytes))
        .catch((error) => {
          this._imagePromise = null;
          throw error;
        });
    }
    this.image = await this._imagePromise;
    return this.image;
  }

  async retrieve(queryText) {
    const safeQuery = validateQueryText(queryText);
    const topK = validateTopK(this.topK);
    if (this.image || this.imagePath) return this._getV5Results(safeQuery);
    const pack = await this._getPack();
    const hits = query(pack, safeQuery, { topK });
    return hits.map((hit) => ({
      node: {
        text: hit.text,
        metadata: {
          score: hit.score,
          source: hit.source ?? null,
          namespace: hit.namespace ?? null,
          id: hit.blockId,
        },
      },
      score: hit.score,
    }));
  }

  async _getV5Results(queryText) {
    const safeQuery = validateQueryText(queryText);
    const topK = validateTopK(this.topK);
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
      return {
        node: {
          text: object ? decoder.decode(object.bytes) : '',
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
        },
        score: 1,
      };
    });
  }
}

function validateTopK(topK) {
  if (
    typeof topK !== 'number' ||
    !Number.isSafeInteger(topK) ||
    Object.is(topK, -0) ||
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
    .replaceAll('\t', ' ');
}
