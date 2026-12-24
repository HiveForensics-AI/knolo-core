import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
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

test('V5 object bytes are only taken from a Uint8Array', () => {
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
    'array of numbers': [...hello],
    ArrayBuffer: hello.slice().buffer,
    DataView: new DataView(hello.slice().buffer),
    Uint8ClampedArray: new Uint8ClampedArray(hello),
    'forged Uint8Array': Object.create(Uint8Array.prototype),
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

test('V5 object bytes are a copy of the Uint8Array of the caller', () => {
  const expected = create(hello).stateRoot;
  for (const bytes of [
    hello.slice(),
    Buffer.from(hello),
    new Uint8Array([0, ...hello, 0]).subarray(1, -1),
    vm.runInNewContext('new Uint8Array(values)', { values: [...hello] }),
  ]) {
    const image = create(bytes);
    bytes.fill(0);
    assert.equal(image.stateRoot, expected);
    const object = mountKnowledgeImageV5(image.bytes).objects.find(
      ({ kind }) => kind === 'document'
    );
    assert.deepEqual([...object.bytes], [...hello]);
  }
});

test('V5 objects may still be empty on purpose', () => {
  const expected = create(new Uint8Array(0)).stateRoot;
  assert.equal(create(Buffer.alloc(0)).stateRoot, expected);
});
