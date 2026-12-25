import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('EQL resolves mixed-case meta keys across WHERE (indexed and unindexed), JOIN, and ORDER BY', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('second block'),
        meta: { docId: 'DOC-1', legacyBlockId: 2 },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('first block'),
        meta: { docId: 'DOC-1', legacyBlockId: 1 },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('other doc block'),
        meta: { docId: 'DOC-2', legacyBlockId: 3 },
      },
      {
        kind: 'manifest',
        bytes: encoder.encode('doc one manifest'),
        meta: { docId: 'doc-1' },
      },
      {
        kind: 'manifest',
        bytes: encoder.encode('doc two manifest'),
        meta: { docId: 'DOC-2' },
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);

  const byText = new Map(
    image.objects.map((obj) => [new TextDecoder().decode(obj.bytes), obj.id])
  );

  // WHERE on mixed-case string meta key (unindexed + indexed)
  const whereQuery = 'FROM chunk WHERE meta.docId = "DOC-1" ORDER BY meta.legacyBlockId ASC';
  const unindexed = queryKnowledgeImageV5(image, whereQuery);
  const indexed = queryKnowledgeImageV5(image, whereQuery, index);
  assert.deepEqual(
    unindexed.hits.map((hit) => hit.objectId),
    [byText.get('first block'), byText.get('second block')]
  );
  assert.deepEqual(indexed.hits, unindexed.hits);
  assert.equal(indexed.resultRoot, unindexed.resultRoot);
  verifyKnowledgeQueryResultV5(image, unindexed);
  verifyKnowledgeQueryResultV5(image, indexed);

  // WHERE on mixed-case numeric meta key (unindexed + indexed)
  const numericQuery = 'FROM chunk WHERE meta.legacyBlockId = 2';
  const numUnindexed = queryKnowledgeImageV5(image, numericQuery);
  const numIndexed = queryKnowledgeImageV5(image, numericQuery, index);
  assert.deepEqual(
    numUnindexed.hits.map((hit) => hit.objectId),
    [byText.get('second block')]
  );
  assert.deepEqual(numIndexed.hits, numUnindexed.hits);
  verifyKnowledgeQueryResultV5(image, numUnindexed);

  // ORDER BY DESC on mixed-case meta key
  const descResult = queryKnowledgeImageV5(
    image,
    'FROM chunk ORDER BY meta.legacyBlockId DESC'
  );
  assert.deepEqual(
    descResult.hits.map((hit) => hit.objectId),
    [
      byText.get('other doc block'),
      byText.get('second block'),
      byText.get('first block'),
    ]
  );
  verifyKnowledgeQueryResultV5(image, descResult);

  // JOIN on mixed-case meta key
  const joinResult = queryKnowledgeImageV5(
    image,
    'FROM chunk JOIN manifest ON meta.docId = meta.docId WHERE meta.docId = "DOC-1" ORDER BY meta.legacyBlockId ASC',
    index
  );
  assert.equal(joinResult.hits.length, 2);
  assert.equal(joinResult.hits[0]?.objectId, byText.get('first block'));
  assert.deepEqual(joinResult.hits[0]?.joinedObjectIds, [byText.get('doc one manifest')]);
  assert.equal(joinResult.hits[1]?.objectId, byText.get('second block'));
  assert.deepEqual(joinResult.hits[1]?.joinedObjectIds, [byText.get('doc one manifest')]);
  verifyKnowledgeQueryResultV5(image, joinResult);
});

test('EQL meta lookup prioritizes exact lowercase key and breaks ties deterministically', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('dual-exact-lower'),
        meta: { docId: 'zeta', docid: 'beta' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('only-mixed-alpha'),
        meta: { docId: 'alpha' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('only-mixed-gamma'),
        meta: { docId: 'gamma' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('mixed-pair-a'),
        meta: { docId: 'omega', DocId: 'delta' },
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const byText = new Map(
    image.objects.map((obj) => [new TextDecoder().decode(obj.bytes), obj.id])
  );

  // WHERE matches both casings on dual-key object, consistent with query index
  const hitLower = queryKnowledgeImageV5(image, 'FROM chunk WHERE meta.docId = "beta"', index);
  const hitUpper = queryKnowledgeImageV5(image, 'FROM chunk WHERE meta.docId = "zeta"', index);
  assert.deepEqual(hitLower.hits.map((h) => h.objectId), [byText.get('dual-exact-lower')]);
  assert.deepEqual(hitUpper.hits.map((h) => h.objectId), [byText.get('dual-exact-lower')]);

  // ORDER BY uses exact lowercase ('beta') over mixed-case ('zeta'),
  // and UTF-8 sorted key ('DocId' -> 'delta') over ('docId' -> 'omega').
  const ordered = queryKnowledgeImageV5(image, 'FROM chunk ORDER BY meta.docId ASC');
  assert.deepEqual(
    ordered.hits.map((h) => h.objectId),
    [
      byText.get('only-mixed-alpha'),
      byText.get('dual-exact-lower'),
      byText.get('mixed-pair-a'),
      byText.get('only-mixed-gamma'),
    ]
  );
  verifyKnowledgeQueryResultV5(image, ordered);
});

test('EQL meta lookup ignores inherited prototype properties without mutating Object.prototype', () => {
  const nullProtoMeta = Object.create(null);
  nullProtoMeta.docId = 'DOC-1';

  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('plain one'),
        meta: nullProtoMeta,
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('plain two'),
        meta: { docId: 'DOC-2' },
      },
    ],
  });

  // Custom-prototype meta objects cannot smuggle inherited keys into a V5 image.
  const customProtoMeta = Object.create({
    inheritedTag: 'leaked',
    inheritedtag: 'leaked',
  });
  customProtoMeta.docId = 'DOC-3';
  assert.throws(() =>
    createKnowledgeImageV5({
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode('custom proto'),
          meta: customProtoMeta,
        },
      ],
    })
  );

  // Built-in inherited Object.prototype keys must not match in WHERE, JOIN, or ORDER BY.
  for (const inheritedField of [
    'meta.toString',
    'meta.constructor',
    'meta.valueOf',
    'meta.hasOwnProperty',
  ]) {
    const whereRes = queryKnowledgeImageV5(
      image,
      `FROM chunk WHERE ${inheritedField} = "x"`
    );
    assert.equal(whereRes.hits.length, 0);

    const joinRes = queryKnowledgeImageV5(
      image,
      `FROM chunk JOIN chunk ON ${inheritedField} = ${inheritedField}`
    );
    assert.equal(joinRes.hits.length, 0);
  }

  const ordered = queryKnowledgeImageV5(
    image,
    'FROM chunk ORDER BY meta.toString ASC'
  );
  const expectedIds = image.objects.map((o) => o.id).sort();
  assert.deepEqual(
    ordered.hits.map((h) => h.objectId),
    expectedIds
  );
  verifyKnowledgeQueryResultV5(image, ordered);

  const ownWhere = queryKnowledgeImageV5(
    image,
    'FROM chunk WHERE meta.docId = "DOC-1"'
  );
  assert.equal(ownWhere.hits.length, 1);
  verifyKnowledgeQueryResultV5(image, ownWhere);
});
