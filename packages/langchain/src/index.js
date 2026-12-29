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
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const WEAKREF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const PROMISE_THEN = Promise.prototype.then;
const NOOP = () => {};

function hasExoticBuiltinBrand(value) {
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [FINALIZATION_SENTINEL]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // Not a Promise.
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    if (hasExoticBuiltinBrand(value)) return false;
    let proto = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return false;
    return true;
  } catch {
    return false;
  }
}

function ownProp(record, key) {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function validateOptionalPath(value, name) {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    LONE_SURROGATE.test(value)
  ) {
    throw new TypeError(`KnoLoRetriever ${name} must be a non-empty valid string.`);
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

export class Document {
  constructor(input = {}) {
    if (!isPlainRecord(input)) {
      throw new TypeError('Document options must be a plain object.');
    }
    const pageContent = ownProp(input, 'pageContent');
    const metadata = ownProp(input, 'metadata');
    this.pageContent = pageContent;
    this.metadata = metadata === undefined ? {} : metadata;
  }
}

export class KnoLoRetriever {
  constructor(options = {}) {
    if (!isPlainRecord(options)) {
      throw new TypeError('KnoLoRetriever options must be a plain object.');
    }
    this.packPath = validateOptionalPath(ownProp(options, 'packPath'), 'packPath');
    this.pack = ownProp(options, 'pack');
    this.imagePath = validateOptionalPath(ownProp(options, 'imagePath'), 'imagePath');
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

  async getRelevantDocuments(queryText) {
    const safeQuery = validateQueryText(queryText);
    const topK = validateTopK(this.topK);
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
    !Number.isSafeInteger(topK) ||
    Object.is(topK, -0) ||
    topK < 1
  ) {
    throw new RangeError('KnoLoRetriever topK must be a positive safe integer.');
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
