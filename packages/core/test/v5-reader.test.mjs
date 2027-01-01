import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
  mountPinnedKnowledgeImageV5,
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

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

test('pinned mounts distinguish encodings of the same V5 state', () => {
  const original = image('orchard guide');
  const compressed = compressKnowledgeImageV5(original.bytes);
  const pin = { sha256: sha256(original.bytes), stateRoot: original.stateRoot };
  assert.equal(
    mountKnowledgeImageV5(compressed.bytes).stateRoot,
    pin.stateRoot
  );
  assert.notEqual(sha256(compressed.bytes), pin.sha256);
  assert.throws(
    () => mountPinnedKnowledgeImageV5(compressed.bytes, pin),
    /SHA-256 mismatch/
  );
  assert.throws(
    () =>
      mountPinnedKnowledgeImageV5(original.bytes, {
        ...pin,
        stateRoot: image('other').stateRoot,
      }),
    /state root mismatch/
  );
  assert.throws(
    () =>
      mountPinnedKnowledgeImageV5(original.bytes, {
        ...pin,
        bytes: original.bytes.length + 1,
      }),
    /byte length mismatch/
  );
  assert.deepEqual(mountPinnedKnowledgeImageV5(original.bytes, pin), original);
});

test('pinned mounts verify the same bytes they return and require both pins', () => {
  const original = image();
  const pin = {
    sha256: sha256(original.bytes),
    stateRoot: original.stateRoot,
    bytes: original.bytes.length,
  };
  const padded = Buffer.alloc(pin.bytes + 8);
  padded.set(original.bytes, 4);
  const mounted = mountPinnedKnowledgeImageV5(padded.subarray(4, -4), pin);
  padded.fill(0);
  assert.deepEqual(mounted, original);
  for (const missing of [
    null,
    {},
    { sha256: pin.sha256 },
    { stateRoot: pin.stateRoot },
    Object.create(pin),
  ]) {
    assert.throws(
      () => mountPinnedKnowledgeImageV5(original.bytes, missing),
      /pin/
    );
  }
  const truncated = original.bytes.slice(0, 8);
  assert.throws(
    () =>
      mountPinnedKnowledgeImageV5(truncated.buffer, {
        sha256: sha256(truncated),
        stateRoot: pin.stateRoot,
      }),
    /truncated header/
  );
});

test('pinned mounts report the pin error for a revoked proxy', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => mountPinnedKnowledgeImageV5(image().bytes, proxy), {
    name: 'Error',
    message: 'V5 image pin requires sha256 and stateRoot.',
  });
});

test('pinned mounts report the pin error when inspecting or reading a field throws', () => {
  const { bytes, stateRoot } = image();
  const pin = { sha256: sha256(bytes), stateRoot, bytes: bytes.length };
  for (const field of Object.keys(pin)) {
    for (const trap of ['getOwnPropertyDescriptor', 'get']) {
      const proxy = new Proxy(pin, {
        [trap](target, key) {
          if (key === field) throw new Error('pin trap failed');
          return Reflect[trap](target, key);
        },
      });
      assert.throws(
        () => mountPinnedKnowledgeImageV5(bytes, proxy),
        {
          name: 'Error',
          message: 'V5 image pin requires sha256 and stateRoot.',
        },
        `${trap} on ${field}`
      );
    }
  }
});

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

test('reader query-index access remains optional', () => {
  const reader = openKnowledgeImageV5(image().bytes);
  assert.equal(reader.getQueryIndex(), undefined);
});
