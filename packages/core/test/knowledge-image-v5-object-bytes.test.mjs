import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeImageStoreV5,
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../dist/index.js';

const hello = new TextEncoder().encode('hello');
const create = (bytes) =>
  createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: hello, meta: { version: 1 } },
      { kind: 'document', bytes, meta: { source: 'guide' } },
    ],
  });

test('V5 object bytes that hold no binary data are rejected', () => {
  const store = new KnowledgeImageStoreV5(create(hello));
  const transaction = store.beginTransaction({ actor: 'writer' });
  const detached = hello.slice();
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  const revocable = Proxy.revocable([...hello], {});
  revocable.revoke();
  const cases = {
    text: 'hello',
    'numeric text': '12',
    undefined,
    null: null,
    number: 5,
    'JSON copy of a Uint8Array': JSON.parse(JSON.stringify(hello)),
    'JSON copy of a Buffer': JSON.parse(JSON.stringify(Buffer.from(hello))),
    DataView: new DataView(hello.slice().buffer),
    Blob: new Blob(['hello']),
    'detached Uint8Array': detached,
    'detached ArrayBuffer': detached.buffer,
    'revoked Proxy': revocable.proxy,
  };
  for (const [name, bytes] of Object.entries(cases)) {
    assert.throws(
      () => create(bytes),
      (error) =>
        error instanceof TypeError &&
        /^objects\[1\]\.bytes must be a Uint8Array\./.test(error.message),
      name
    );
    assert.throws(
      () => transaction.addObject({ kind: 'document', bytes, meta: {} }),
      (error) =>
        error instanceof TypeError &&
        /^object\.bytes must be a Uint8Array\./.test(error.message),
      name
    );
  }
  assert.deepEqual(transaction.objects, []);
});

test('V5 object bytes keep their content for every binary source', () => {
  const expected = create(hello).stateRoot;
  for (const bytes of [
    Buffer.from(hello),
    hello.slice().buffer,
    [...hello],
    new Uint8ClampedArray(hello),
  ]) {
    const image = create(bytes);
    assert.equal(image.stateRoot, expected);
    const object = mountKnowledgeImageV5(image.bytes).objects.find(
      ({ kind }) => kind === 'document'
    );
    assert.deepEqual([...object.bytes], [...hello]);
  }
});

test('V5 objects may still be empty on purpose', () => {
  const expected = create(new Uint8Array(0)).stateRoot;
  for (const bytes of [Buffer.alloc(0), new ArrayBuffer(0), []])
    assert.equal(create(bytes).stateRoot, expected);
});
