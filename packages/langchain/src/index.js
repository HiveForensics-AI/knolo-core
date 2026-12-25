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

export class KnoLoRetriever {
  constructor({ packPath, pack, imagePath, image, topK = 5 } = {}) {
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
          source: v5Source(object),
          namespace: metaText(object, 'namespace'),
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

// Migrated V4 chunks record docId, skill and persona packs record source, and
// box images record path.
function v5Source(object) {
  return (
    metaText(object, 'docId') ??
    metaText(object, 'source') ??
    metaText(object, 'path')
  );
}

function metaText(object, key) {
  const value = object?.meta[key];
  return typeof value === 'string' ? value : null;
}

function validateTopK(topK) {
  if (typeof topK !== 'number' || !Number.isSafeInteger(topK) || topK < 1) {
    throw new RangeError('KnoLoRetriever topK must be a positive safe integer.');
  }
  return topK;
}

function escapeEqlString(value) {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}
