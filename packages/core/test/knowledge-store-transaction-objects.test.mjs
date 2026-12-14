import assert from 'node:assert/strict';
import test from 'node:test';
import { KnowledgeImageStoreV5, createKnowledgeImageV5 } from '../dist/index.js';

const encoder = new TextEncoder();

function store() {
  return new KnowledgeImageStoreV5(
    createKnowledgeImageV5({
      actor: 'store-test',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('base'), meta: {} }],
    })
  );
}

test('V5 transactions reject object bytes that are not a Uint8Array', () => {
  // On main, 'hello' committed an empty chunk, 3 and '5' committed zero bytes,
  // and a Uint16Array or plain array was copied value by value into bytes.
  for (const bytes of ['hello', '5', 3, null, undefined, [104, 105], new Uint16Array([1, 256]), new ArrayBuffer(2), new DataView(new ArrayBuffer(2)), { 0: 1, length: 1 }]) {
    const target = store();
    const tx = target.beginTransaction();
    assert.throws(() => tx.addObject({ kind: 'chunk', bytes, meta: {} }), /^Error: V5 transaction object bytes must be a Uint8Array\.$/);
    assert.equal(tx.objects.length, 0);
    tx.rollback();
    assert.equal(target.snapshot().objects.length, 1);
  }
});

test('V5 transactions reject meta that is not an object and entries that are not objects', () => {
  for (const meta of [null, undefined, 'ab', ['source'], 7]) {
    const tx = store().beginTransaction();
    assert.throws(() => tx.addObject({ kind: 'chunk', bytes: encoder.encode('x'), meta }), /^Error: V5 transaction object meta must be an object\.$/);
  }
  for (const object of [null, undefined, 'chunk', 5]) {
    const tx = store().beginTransaction();
    assert.throws(() => tx.addObject(object), /^Error: V5 transaction object must be an object\.$/);
  }
  const tx = store().beginTransaction();
  assert.throws(() => tx.addObjects([{ kind: 'chunk', bytes: encoder.encode('ok'), meta: {} }, { kind: 'chunk', bytes: 'bad', meta: {} }]), /bytes must be a Uint8Array/);
});

test('valid transaction objects commit exactly as before', () => {
  const target = store();
  const source = encoder.encode('framing|payload|framing');
  const view = source.subarray(8, 15);
  const tx = target.beginTransaction();
  const meta = { source: 'a.md' };
  tx.addObject({ kind: 'chunk', bytes: view, meta });
  tx.addObject({ kind: 'chunk', bytes: Buffer.from('buffer bytes'), meta: {} });
  view[0] = 0;
  meta.source = 'changed.md';
  const snapshot = tx.commit();
  const texts = snapshot.objects.map((object) => new TextDecoder().decode(object.bytes)).sort();
  assert.deepEqual(texts, ['base', 'buffer bytes', 'payload']);
  const payload = snapshot.objects.find((object) => new TextDecoder().decode(object.bytes) === 'payload');
  assert.deepEqual(payload.meta, { source: 'a.md' });
  const direct = createKnowledgeImageV5({
    baseImage: store().snapshot(),
    actor: 'knolo-transaction',
    objects: [
      { kind: 'chunk', bytes: encoder.encode('payload'), meta: { source: 'a.md' } },
      { kind: 'chunk', bytes: encoder.encode('buffer bytes'), meta: {} },
    ],
  });
  assert.equal(snapshot.objectRoot, direct.objectRoot);
});
