import {
  mountKnowledgeImageV5,
  query,
  queryKnowledgeImageV5,
} from '@knolo/core';

const DEFAULT_MAX_IMAGE_BYTES = 250 * 1024 * 1024;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export class Document {
  constructor({ pageContent, metadata = {} }) {
    this.pageContent = pageContent;
    this.metadata = metadata;
  }
}

export class KnoLoRetriever {
  constructor(options = {}) {
    if (!isPlainRecord(options)) {
      throw new TypeError('KnoLoRetriever options must be an object.');
    }
    const packPath = ownProperty(options, 'packPath');
    const pack = ownProperty(options, 'pack');
    const imagePath = ownProperty(options, 'imagePath');
    const image = ownProperty(options, 'image');
    const topK = ownProperty(options, 'topK');
    const maxImageBytes = ownProperty(options, 'maxImageBytes');
    this.packPath = validateOptionalPath(packPath, 'packPath');
    this.pack = pack;
    this.imagePath = validateOptionalPath(imagePath, 'imagePath');
    this.image = image;
    this.topK = validateTopK(topK === undefined ? 5 : topK);
    this.maxImageBytes = validateMaxImageBytes(
      maxImageBytes === undefined ? DEFAULT_MAX_IMAGE_BYTES : maxImageBytes
    );
    this._packPromise = null;
    this._imagePromise = null;
  }

  async _getPack() {
    if (this.pack) return this.pack;
    const packPath = validateOptionalPath(this.packPath, 'packPath');
    if (!this._packPromise) {
      if (!packPath) {
        throw new Error('KnoLoRetriever requires either pack or packPath.');
      }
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
    const imagePath = validateOptionalPath(this.imagePath, 'imagePath');
    const maxImageBytes = validateMaxImageBytes(this.maxImageBytes);
    if (!this._imagePromise) {
      if (!imagePath) {
        throw new Error('KnoLoRetriever requires either image or imagePath.');
      }
      this._imagePromise = readBoundedImageFile(imagePath, maxImageBytes)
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
    if (this.image || this.imagePath) return this._getV5Documents(queryText);
    const pack = await this._getPack();
    const hits = query(pack, queryText, { topK });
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
    if (!queryText.trim()) return [];
    const image = await this._getImage();
    const result = queryKnowledgeImageV5(
      image,
      `FROM * SEARCH "${escapeEqlString(queryText)}" LIMIT ${Math.min(topK, 1000)}`
    );
    const objects = new Map(image.objects.map((object) => [object.id, object]));
    return result.hits.map((hit) => {
      const object = objects.get(hit.objectId);
      return new Document({
        pageContent: object ? decodeObjectUtf8(object.bytes) : '',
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

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    // A stripped Error retains its built-in brand. Do not let a custom tag mask it.
    return (
      !(Symbol.toStringTag in value) &&
      Object.prototype.toString.call(value) === '[object Object]'
    );
  } catch {
    // Even Array.isArray throws on a revoked proxy.
    return false;
  }
}

function ownProperty(record, key) {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function validateOptionalPath(value, name) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new TypeError(
      `KnoLoRetriever ${name} must be a non-empty string without NUL bytes.`
    );
  }
  return value;
}

function validateTopK(topK) {
  if (typeof topK !== 'number' || !Number.isSafeInteger(topK) || topK < 1) {
    throw new RangeError(
      'KnoLoRetriever topK must be a positive safe integer.'
    );
  }
  return topK;
}

function validateMaxImageBytes(maxImageBytes) {
  if (
    typeof maxImageBytes !== 'number' ||
    !Number.isSafeInteger(maxImageBytes) ||
    maxImageBytes < 1
  ) {
    throw new RangeError(
      'KnoLoRetriever maxImageBytes must be a positive safe integer.'
    );
  }
  return maxImageBytes;
}

function decodeObjectUtf8(bytes) {
  try {
    return FATAL_UTF8_DECODER.decode(bytes);
  } catch {
    throw new Error('KnoLoRetriever V5 object bytes must be valid UTF-8.');
  }
}

async function readBoundedImageFile(imagePath, maxImageBytes) {
  const { open, stat } = await import('node:fs/promises');
  const maxBytes = BigInt(maxImageBytes);
  const info = await stat(imagePath, { bigint: true });
  if (!info.isFile()) {
    throw new Error('KnoLoRetriever imagePath must reference a regular file.');
  }
  if (info.size > maxBytes) {
    throw new RangeError(
      `KnoLoRetriever image exceeds maximum size (${maxImageBytes} bytes).`
    );
  }
  const handle = await open(imagePath, 'r');
  try {
    const fdInfo = await handle.stat({ bigint: true });
    if (!fdInfo.isFile()) {
      throw new Error(
        'KnoLoRetriever imagePath must reference a regular file.'
      );
    }
    if (fdInfo.size > maxBytes) {
      throw new RangeError(
        `KnoLoRetriever image exceeds maximum size (${maxImageBytes} bytes).`
      );
    }
    const bytes = await handle.readFile();
    if (bytes.byteLength > maxImageBytes) {
      throw new RangeError(
        `KnoLoRetriever image exceeds maximum size (${maxImageBytes} bytes).`
      );
    }
    return bytes;
  } finally {
    await handle.close();
  }
}

function escapeEqlString(value) {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}
