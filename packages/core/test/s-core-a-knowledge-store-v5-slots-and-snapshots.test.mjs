import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  KnowledgeImageStoreV5,
  createKnowledgeImageV5,
} from '../dist/index.js';

function genesis() {
  return createKnowledgeImageV5({
    actor: 'fixture',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('genesis'),
        meta: { v: 1 },
      },
    ],
  });
}

test('KnowledgeImageStoreV5 detaches persist snapshots so buffer transfers cannot corrupt committed store state', () => {
  const store = new KnowledgeImageStoreV5(genesis());
  const tx = store.beginTransaction({ actor: 'writer-persist' });
  tx.addObject({
    kind: 'source',
    bytes: new TextEncoder().encode('payload-1'),
    meta: { nested: { tag: 'v1' } },
  });

  const committed = tx.commitWith((persisted) => {
    // Transferring persisted.bytes.buffer detaches it (Node 20 & 22 safe).
    structuredClone(persisted.bytes.buffer, {
      transfer: [persisted.bytes.buffer],
    });
  });

  const snap = store.snapshot();
  assert.equal(snap.stateRoot, committed.stateRoot);
  assert.equal(snap.objects.length, 2);
  assert.deepEqual(
    snap.objects.map((o) => new TextDecoder().decode(o.bytes)).sort(),
    ['genesis', 'payload-1']
  );
});

test('KnowledgeImageStoreV5 rejects exotic inputs, inherited bytes/actor, non-Uint8Array bytes, detached buffers, and deep-snapshots meta atomically', () => {
  const initial = genesis();

  // Cross-realm Uint8Array & ArrayBuffer accepted via intrinsic slots
  const crossRealmBytes = vm.runInNewContext(
    `new Uint8Array(${JSON.stringify([...initial.bytes])})`
  );
  const crossStore = new KnowledgeImageStoreV5(crossRealmBytes);
  assert.equal(crossStore.stateRoot, initial.stateRoot);

  // Inherited .bytes rejected
  const inheritedImage = Object.create({ bytes: initial.bytes });
  assert.throws(
    () => new KnowledgeImageStoreV5(inheritedImage),
    /mounted image/i
  );

  // Exotic stripped/tag-spoofed Error rejected
  const strippedError = Object.assign(new Error('x'), { bytes: initial.bytes });
  Object.setPrototypeOf(strippedError, null);
  assert.throws(
    () => new KnowledgeImageStoreV5(strippedError),
    /mounted image/i
  );

  const store = new KnowledgeImageStoreV5(initial);

  // Exotic / blank beginTransaction options rejected
  const strippedOpts = Object.assign(new Error('x'), { actor: 'alice' });
  Object.setPrototypeOf(strippedOpts, null);
  const tagSpoofedOpts = Object.assign(new Error('x'), { actor: 'alice' });
  Object.setPrototypeOf(tagSpoofedOpts, null);
  Object.defineProperty(tagSpoofedOpts, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  for (const badOpts of [
    strippedOpts,
    tagSpoofedOpts,
    { actor: '   ' },
    { actor: 42 },
  ]) {
    assert.throws(() => store.beginTransaction(badOpts), /transaction/i);
  }

  // Custom prototype whose parent is null rejected; true null-prototype options use default actor
  const inheritedOpts = Object.create(
    Object.assign(Object.create(null), { actor: 'evil' })
  );
  assert.throws(() => store.beginTransaction(inheritedOpts), /plain object/i);
  const txDefault = store.beginTransaction(Object.create(null));
  assert.equal(txDefault.actor, 'knolo-transaction');
  txDefault.rollback();

  const tx = store.beginTransaction({ actor: 'writer-a' });

  // Non-Uint8Array bytes (including numbers, strings, arrays, Int32Array) MUST throw
  for (const badBytes of [5, 'abc', [1, 2, 3], new Int32Array([1]), null, {}]) {
    assert.throws(
      () => tx.addObject({ kind: 'source', bytes: badBytes, meta: {} }),
      /Uint8Array/i
    );
  }

  // Detached ArrayBuffer rejected even if bytes.buffer is shadowed
  const ab = new ArrayBuffer(4);
  const detachedView = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  Object.defineProperty(detachedView, 'buffer', {
    value: new ArrayBuffer(4),
    configurable: true,
  });
  assert.throws(
    () => tx.addObject({ kind: 'source', bytes: detachedView, meta: {} }),
    /detached/i
  );

  // Non-plain meta rejected
  for (const badMeta of [null, [], 'str', new Date(), strippedOpts]) {
    assert.throws(
      () =>
        tx.addObject({
          kind: 'source',
          bytes: new Uint8Array([1]),
          meta: badMeta,
        }),
      /meta/i
    );
  }

  // Deep meta snapshotting prevents post-staging mutation
  const nestedMeta = { nested: { label: 'original' }, list: ['a'] };
  tx.addObject({
    kind: 'source',
    bytes: new TextEncoder().encode('hello'),
    meta: nestedMeta,
  });
  nestedMeta.nested.label = 'mutated';
  nestedMeta.list.push('tampered');
  assert.deepEqual(tx.objects[0].meta, {
    nested: { label: 'original' },
    list: ['a'],
  });

  // Atomic addObjects: failure on second item leaves tx.objects unchanged
  const countBefore = tx.objects.length;
  assert.throws(
    () =>
      tx.addObjects([
        { kind: 'source', bytes: new Uint8Array([9]), meta: { ok: true } },
        { kind: 'source', bytes: 99, meta: {} },
      ]),
    /Uint8Array/i
  );
  assert.equal(tx.objects.length, countBefore);

  // Sparse array in addObjects rejected
  const sparse = [{ kind: 'source', bytes: new Uint8Array([1]), meta: {} }, ,];
  assert.throws(() => tx.addObjects(sparse), /dense/i);

  tx.rollback();
});
