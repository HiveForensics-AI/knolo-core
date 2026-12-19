import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  compressKnowledgeImageV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  createKnowledgeQuerySessionV5,
  digestDomain,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

function fixture() {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Alpha handbook\nProject launch notes and annual refunds.'
        ),
        meta: { group: 'A', rank: 3 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Beta handbook\nAnnual refunds and release notes.'
        ),
        meta: { group: 'B', rank: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Gamma handbook\nProject launch overview.'
        ),
        meta: { group: 'A', rank: 2 },
      },
      {
        kind: 'source',
        bytes: new TextEncoder().encode('Source A'),
        meta: { group: 'A', rank: 4 },
      },
      {
        kind: 'source',
        bytes: new TextEncoder().encode('Source B'),
        meta: { group: 'B', rank: 5 },
      },
    ],
  });
}

test('V5 query sessions preserve complete results and replay across query forms', () => {
  const image = fixture();
  const index = createKnowledgeQueryIndexV5(image);
  const sessions = [
    createKnowledgeQuerySessionV5(image),
    createKnowledgeQuerySessionV5(image, index),
  ];
  const expressions = [
    'FROM * LIMIT 20',
    'FROM chunk WHERE meta.group = "a" ORDER BY meta.rank DESC LIMIT 2',
    'FROM chunk JOIN source ON meta.group = meta.group ORDER BY meta.rank ASC LIMIT 2',
    'FROM chunk SEARCH "annual refunds" LIMIT 10',
    'FROM chunk SEARCH "missing" LIMIT 1',
  ];
  const plans = expressions.flatMap((expression) => [
    expression,
    parseKnowledgeQueryV5(expression),
  ]);
  for (const mode of ['all', 'any', 'partial']) {
    plans.push({
      ...parseKnowledgeQueryV5('FROM chunk LIMIT 2'),
      textQuery: {
        mode,
        rank: 'relevance',
        terms: [
          { text: 'annual refunds', phrase: true },
          { text: 'project', phrase: false },
        ],
      },
    });
  }
  for (const session of sessions) {
    assert.equal(session.stateRoot, image.stateRoot);
    assert.equal(session.commitDigest, image.commitDigest);
    for (const plan of plans) {
      const expected = queryKnowledgeImageV5(image, plan);
      const actual = session.query(plan);
      assert.deepEqual(actual, expected);
      verifyKnowledgeQueryResultV5(image, actual);
    }
  }
});

test('V5 query sessions own Buffer, typed-array, ArrayBuffer and subarray inputs', () => {
  const image = fixture();
  const expected = queryKnowledgeImageV5(image, 'FROM * LIMIT 20');
  for (const make of [
    (bytes) => Buffer.from(bytes),
    (bytes) => Uint8Array.from(bytes),
    (bytes) => Uint8Array.from(bytes).buffer,
    (bytes) => {
      const buffer = new SharedArrayBuffer(bytes.length);
      new Uint8Array(buffer).set(bytes);
      return buffer;
    },
    (bytes) => {
      const padded = new Uint8Array(bytes.length + 20);
      padded.set(bytes, 7);
      return padded.subarray(7, 7 + bytes.length);
    },
  ]) {
    const input = make(image.bytes);
    const session = createKnowledgeQuerySessionV5(input);
    const view = input instanceof Uint8Array ? input : new Uint8Array(input);
    view.fill(0);
    assert.deepEqual(session.query('FROM * LIMIT 20'), expected);
    assert.throws(() => queryKnowledgeImageV5(input, 'FROM * LIMIT 20'));
  }
});

test('V5 query sessions retain private image and index state after caller mutations', () => {
  const image = fixture();
  const index = createKnowledgeQueryIndexV5(image);
  const expression = 'FROM chunk WHERE meta.group = "a" LIMIT 20';
  const expected = queryKnowledgeImageV5(image, expression);
  const session = createKnowledgeQuerySessionV5(image, index);
  image.bytes.fill(0);
  image.objects[0].bytes.fill(0);
  image.objects[0].meta.group = 'changed';
  image.objects.length = 0;
  index.objectIds.length = 0;
  for (const posting of Object.values(index.kindPostings)) posting.length = 0;
  for (const key of Object.keys(index.fieldPostings))
    delete index.fieldPostings[key];
  index.indexRoot = `sha256-${'0'.repeat(64)}`;
  assert.deepEqual(session.query(expression), expected);
  assert.throws(() => {
    session.stateRoot = 'changed';
  }, TypeError);
});

test('V5 query session results and supplied plans cannot mutate later results', () => {
  const image = fixture();
  const session = createKnowledgeQuerySessionV5(image);
  const expression =
    'FROM chunk JOIN source ON meta.group = meta.group LIMIT 1';
  const expected = queryKnowledgeImageV5(image, expression);
  const plan = parseKnowledgeQueryV5(expression);
  const first = session.query(plan);
  first.hits[0].joinedObjectIds.length = 0;
  first.hits.length = 0;
  first.plan.filters.push({ field: 'kind', op: '=', value: 'metadata' });
  assert.deepEqual(session.query(expression), expected);
});

test('V5 query sessions reject corrupt bytes, stale indexes and tampered postings', () => {
  const image = fixture();
  const corrupt = image.bytes.slice();
  corrupt.fill(0);
  assert.throws(() => createKnowledgeQuerySessionV5(corrupt));
  const other = createKnowledgeImageV5({ objects: [] });
  assert.throws(
    () =>
      createKnowledgeQuerySessionV5(other, createKnowledgeQueryIndexV5(image)),
    /index/i
  );
  const index = createKnowledgeQueryIndexV5(image);
  index.objectIds.reverse();
  assert.throws(
    () => createKnowledgeQuerySessionV5(image, index),
    /sorted|index/i
  );
  const forged = createKnowledgeQueryIndexV5(other);
  forged.stateRoot = image.stateRoot;
  const { indexRoot, ...body } = forged;
  forged.indexRoot = digestDomain('query-index', canonicalCbor(body));
  assert.throws(
    () => createKnowledgeQuerySessionV5(image, forged),
    /contents.*image/i
  );
  const changedWrapper = { ...image, objects: [] };
  assert.deepEqual(
    createKnowledgeQuerySessionV5(changedWrapper).query('FROM *'),
    queryKnowledgeImageV5(image.bytes, 'FROM *')
  );
});

test('V5 query sessions enforce the ordinary expression and plan checks', () => {
  const image = fixture();
  const session = createKnowledgeQuerySessionV5(image);
  for (const expression of [
    '',
    'DELETE FROM chunk',
    { ...parseKnowledgeQueryV5('FROM *'), version: 2 },
    {
      ...parseKnowledgeQueryV5('FROM *'),
      textQuery: { mode: 'invalid', rank: 'id', terms: [] },
    },
  ]) {
    assert.throws(() => queryKnowledgeImageV5(image, expression));
    assert.throws(() => session.query(expression));
  }
});

test('V5 query sessions avoid full-image copies after initialization', () => {
  const image = fixture();
  const session = createKnowledgeQuerySessionV5(
    image,
    createKnowledgeQueryIndexV5(image)
  );
  const original = Uint8Array.prototype.slice;
  let fullCopies = 0;
  Uint8Array.prototype.slice = function (...args) {
    const result = Reflect.apply(original, this, args);
    if (result.byteLength === image.bytes.length) fullCopies++;
    return result;
  };
  try {
    // Establish that instrumentation detects the ordinary API's remount.
    queryKnowledgeImageV5(image, 'FROM chunk LIMIT 1');
    assert.ok(fullCopies > 0);
    fullCopies = 0;
    for (let i = 0; i < 20; i++)
      session.query(`FROM chunk WHERE meta.rank = ${i % 4} LIMIT 1`);
    assert.equal(fullCopies, 0);
  } finally {
    Uint8Array.prototype.slice = original;
  }
});

test('V5 query sessions work with compressed and migrated conformance images', () => {
  const image = fixture();
  const inputs = [compressKnowledgeImageV5(image.bytes).bytes];
  for (const name of ['knowledge-image-v5', 'migrated-v4-claims-agents']) {
    inputs.push(
      Uint8Array.from(
        Buffer.from(
          readFileSync(
            new URL(
              `../../../conformance/v5/${name}.fixture.base64`,
              import.meta.url
            ),
            'utf8'
          ).trim(),
          'base64'
        )
      )
    );
  }
  for (const input of inputs) {
    const session = createKnowledgeQuerySessionV5(input);
    assert.deepEqual(
      session.query('FROM * LIMIT 100'),
      queryKnowledgeImageV5(input, 'FROM * LIMIT 100')
    );
  }
});
