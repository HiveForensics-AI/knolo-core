import {
  mountKnowledgeImageV5,
  query,
  queryKnowledgeImageV5,
} from '@knolo/core';

export class Document {
  constructor({ pageContent, metadata = {} }) {
    this.pageContent = pageContent;
    this.metadata = metadata;
  }
}

const MAX_V5_IMAGE_BYTES = 512 * 1024 * 1024;
const READ_CHUNK_BYTES = 65_536;
const HAS_OWN = Object.prototype.hasOwnProperty;

async function readBoundedImageFile(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim() || filePath.includes('\0')) {
    throw new Error('KnoLoRetriever imagePath must be a non-empty string without NUL bytes.');
  }
  const [{ constants }, { open }] = await Promise.all([
    import('node:fs'),
    import('node:fs/promises'),
  ]);
  const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0);
  const handle = await open(filePath, flags);
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error('KnoLoRetriever imagePath must be a regular file.');
    }
    if (info.size > MAX_V5_IMAGE_BYTES) {
      throw new Error('KnoLoRetriever image exceeds maximum size limit.');
    }
    const chunks = [];
    let total = 0;
    for (;;) {
      const want = Math.min(READ_CHUNK_BYTES, MAX_V5_IMAGE_BYTES - total + 1);
      const buf = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(buf, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_V5_IMAGE_BYTES) {
        throw new Error('KnoLoRetriever image exceeds maximum size limit.');
      }
      chunks.push(buf.subarray(0, bytesRead));
    }
    return new Uint8Array(Buffer.concat(chunks, total));
  } finally {
    await handle.close().catch(() => {});
  }
}

export class KnoLoRetriever {
  constructor(options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('KnoLoRetriever options must be an object.');
    }
    this.packPath = HAS_OWN.call(options, 'packPath') ? options.packPath : undefined;
    this.pack = HAS_OWN.call(options, 'pack') ? options.pack : undefined;
    this.imagePath = HAS_OWN.call(options, 'imagePath') ? options.imagePath : undefined;
    this.image = HAS_OWN.call(options, 'image') ? options.image : undefined;
    const rawTopK = HAS_OWN.call(options, 'topK') ? options.topK : undefined;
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
      this._imagePromise = readBoundedImageFile(this.imagePath)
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
    if (typeof queryText !== 'string') {
      throw new TypeError('KnoLoRetriever query must be a string.');
    }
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
        pageContent: object ? new TextDecoder().decode(object.bytes) : '',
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
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}
