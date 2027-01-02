import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  digestDomain,
  queryIndexFromKnowledgeImageV5,
  queryKnowledgeImageV5,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

test('VQF query-index codec preserves __proto__ posting keys across encode and decode', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: '__proto__',
        bytes: new TextEncoder().encode('Alpha proto kind'),
        meta: { owner: 'team-a' },
      },
      {
        kind: 'constructor',
        bytes: new TextEncoder().encode('Beta constructor kind'),
        meta: { owner: 'team-b' },
      },
    ],
  });

  const index = createKnowledgeQueryIndexV5(image);
  const logical = serializeKnowledgeQueryIndexV1(index);

  const encoded = encodeVqfQueryIndexPayload(logical);
  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);

  const compressedSidecar = serializeCompressedKnowledgeQueryIndexV1(index);
  const restored = deserializeKnowledgeQueryIndexV1(compressedSidecar);
  assert.equal(
    Object.prototype.hasOwnProperty.call(restored.kindPostings, '__proto__'),
    true
  );
  assert.deepEqual(restored, index);

  const compressedImage = compressKnowledgeImageV5(image.bytes, {
    objects: false,
    events: false,
    index: true,
  });
  const mountedIndex = queryIndexFromKnowledgeImageV5(compressedImage);
  assert.ok(mountedIndex);
  assert.equal(mountedIndex.indexRoot, index.indexRoot);
  assert.deepEqual(
    queryKnowledgeImageV5(
      compressedImage,
      'FROM __proto__ LIMIT 10',
      mountedIndex
    ).hits,
    queryKnowledgeImageV5(image, 'FROM __proto__ LIMIT 10').hits
  );
});

test('VQF query-index codec preserves __proto__ keys in both kindPostings and fieldPostings', () => {
  const objId = `sha256-${'1'.repeat(64)}`;
  const stateRoot = `sha256-${'2'.repeat(64)}`;
  const kindPostings = Object.create(null);
  kindPostings['__proto__'] = [objId];
  const fieldPostings = Object.create(null);
  fieldPostings['__proto__'] = [objId];
  const body = {
    fieldPostings,
    kindPostings,
    objectIds: [objId],
    stateRoot,
    version: 1,
  };
  const indexRoot = digestDomain('query-index', canonicalCbor(body));
  const logical = canonicalCbor({ ...body, indexRoot });

  const encoded = encodeVqfQueryIndexPayload(logical);
  assert.equal(encoded.statistics.kindKeyCount, 1);
  assert.equal(encoded.statistics.fieldKeyCount, 1);
  assert.equal(encoded.statistics.postingIdCount, 2);

  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);
  assert.deepEqual(decoded.statistics, encoded.statistics);
});
