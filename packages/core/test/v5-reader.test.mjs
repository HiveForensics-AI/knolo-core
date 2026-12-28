import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  openKnowledgeImageV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

function image(source = 'alpha') {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode(source),
        meta: { n: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('beta'),
        meta: { n: 2 },
      },
    ],
  });
}

test('openKnowledgeImageV5 verifies once and selectively returns owned objects', () => {
  const original = image();
  const reader = openKnowledgeImageV5(original.bytes);
  assert.equal(reader.stateRoot, original.stateRoot);
  assert.equal(reader.commitDigest, original.commitDigest);
  const alpha = original.objects.find(
    (object) => new TextDecoder().decode(object.bytes) === 'alpha'
  );
  const first = reader.getObject(alpha.id);
  assert.ok(first);
  first.bytes[0] ^= 0xff;
  first.meta.n = 99;
  const second = reader.getObject(alpha.id);
  assert.equal(new TextDecoder().decode(second.bytes), 'alpha');
  assert.equal(second.meta.n, 1n);
  assert.equal(
    reader.getObjects(['missing', original.objects[1].id]).length,
    1
  );
  assert.equal(reader.materialize().stateRoot, original.stateRoot);
});

test('openKnowledgeImageV5 owns its input and rejects corruption before reads', () => {
  const original = image();
  const input = original.bytes.slice();
  const reader = openKnowledgeImageV5(input);
  input[input.length - 1] ^= 1;
  assert.equal(reader.materialize().stateRoot, original.stateRoot);
  const corrupt = original.bytes.slice();
  corrupt[corrupt.length - 1] ^= 1;
  assert.throws(() => openKnowledgeImageV5(corrupt));
});

test('openKnowledgeImageV5 keeps its snapshot when a Buffer is reused', () => {
  const first = compressKnowledgeImageV5(image('alpha').bytes);
  const second = compressKnowledgeImageV5(image('bravo').bytes);
  assert.equal(first.bytes.length, second.bytes.length);
  assert.notEqual(first.stateRoot, second.stateRoot);

  const input = Buffer.from(first.bytes);
  const reader = openKnowledgeImageV5(input);
  input.set(second.bytes);

  const snapshot = reader.materialize();
  assert.equal(reader.stateRoot, first.stateRoot);
  assert.equal(reader.commitDigest, first.commitDigest);
  assert.deepEqual(reader.commit, first.commit);
  assert.equal(snapshot.stateRoot, first.stateRoot);
  assert.equal(snapshot.commitDigest, first.commitDigest);
  assert.deepEqual(snapshot.commit, first.commit);
  assert.deepEqual(snapshot.objects, first.objects);

  const alpha = queryKnowledgeImageV5(snapshot, 'FROM source SEARCH "alpha"');
  const bravo = queryKnowledgeImageV5(snapshot, 'FROM source SEARCH "bravo"');
  assert.equal(alpha.hits.length, 1);
  assert.equal(bravo.hits.length, 0);
});

test('openKnowledgeImageV5 protects nested metadata and commit state', () => {
  const original = createKnowledgeImageV5({
    actor: 'reader-ownership-test',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('test'),
        meta: { nested: { allowed: true }, tags: ['original'] },
      },
    ],
  });
  const reader = openKnowledgeImageV5(original.bytes);
  const id = original.objects[0].id;

  const object = reader.getObject(id);
  object.meta.nested.allowed = false;
  object.meta.tags.push('changed');
  assert.equal(reader.getObject(id).meta.nested.allowed, true);
  assert.deepEqual(reader.getObject(id).meta.tags, ['original']);

  const expectedCommit = structuredClone(reader.commit);
  reader.commit.views.lexical = 'sha256-' + '0'.repeat(64);
  reader.commit.parents.push('sha256-' + '1'.repeat(64));
  assert.deepEqual(reader.commit, expectedCommit);
});

test('reader returns owned byte ranges from plain and compressed objects', () => {
  const text = 'café€\n'.repeat(1024);
  const original = image(text);
  const source = original.objects.find((object) => object.kind === 'source');
  const compressed = compressKnowledgeImageV5(original.bytes);
  assert.ok(compressed.bytes.length < original.bytes.length);
  for (const built of [original, compressed]) {
    const input = Buffer.from(built.bytes);
    const reader = openKnowledgeImageV5(input);
    input.fill(0);
    const page = reader.getObjectRange(source.id, 5, 8);
    assert.deepEqual(page, new TextEncoder().encode('€'));
    assert.equal(page.buffer.byteLength, 3);
    page.fill(0);
    assert.deepEqual(
      reader.getObjectRange(source.id, 6, 8),
      source.bytes.slice(6, 8)
    );
    const end = source.bytes.length;
    assert.deepEqual(
      reader.getObjectRange(source.id, end - 1, end),
      Uint8Array.of(10)
    );
    assert.equal(reader.getObjectRange(source.id, end, end).length, 0);
    assert.equal(reader.getObjectRange('missing', 0, 1), undefined);
    assert.deepEqual(reader.getObject(source.id), source);
  }
});

test('reader rejects invalid byte bounds instead of clipping a citation', () => {
  const original = image();
  const reader = openKnowledgeImageV5(original.bytes);
  const { id, bytes } = original.objects[0];
  for (const [start, end] of [
    [-1, 1],
    [2, 1],
    [0, bytes.length + 1],
    [0.5, 1],
    [0, NaN],
    ['0', 1],
    [0, undefined],
  ]) {
    assert.throws(() => reader.getObjectRange(id, start, end), RangeError);
  }
});

test('reader query-index access remains optional', () => {
  const reader = openKnowledgeImageV5(image().bytes);
  assert.equal(reader.getQueryIndex(), undefined);
});
