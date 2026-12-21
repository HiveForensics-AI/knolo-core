import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  KnowledgeImageStoreV5,
  createKnowledgeImageV5,
} from '../dist/index.js';

test('KnowledgeImageStoreV5 accepts cross-realm bytes and rejects forged/detached/inherited image inputs', () => {
  const image = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('genesis'),
        meta: { version: 1 },
      },
    ],
  });

  // Cross-realm Uint8Array works for store initialization.
  const crossBytes = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(image.bytes),
  });
  assert.equal(crossBytes instanceof Uint8Array, false);
  const store = new KnowledgeImageStoreV5(crossBytes);
  assert.equal(store.stateRoot, image.stateRoot);

  // Forged prototypes, detached buffers, and inherited bytes properties fail closed.
  const forgedU8 = Object.create(Uint8Array.prototype);
  assert.throws(
    () => new KnowledgeImageStoreV5(forgedU8),
    /Malformed V5 store/i
  );

  const inheritedBytes = Object.create({ bytes: image.bytes });
  assert.throws(
    () => new KnowledgeImageStoreV5(inheritedBytes),
    /Malformed V5 store/i
  );

  const ab = image.bytes.buffer.slice(0);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => new KnowledgeImageStoreV5(ab), /Malformed V5 store/i);
});

test('KnowledgeTransactionV5.addObject rejects numeric/non-binary/forged/detached bytes and copies via internal slots', () => {
  const image = createKnowledgeImageV5({ objects: [] });
  const store = new KnowledgeImageStoreV5(image);
  const tx = store.beginTransaction({ actor: 'writer' });

  // Numeric bytes must never allocate in new Uint8Array(n).
  assert.throws(
    () => tx.addObject({ kind: 'chunk', bytes: 100_000_000, meta: {} }),
    /Uint8Array/i
  );
  assert.throws(
    () =>
      tx.addObject({
        kind: 'chunk',
        bytes: Object.create(Uint8Array.prototype),
        meta: {},
      }),
    /Uint8Array/i
  );

  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  detached.set([1, 2, 3, 4]);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => tx.addObject({ kind: 'chunk', bytes: detached, meta: {} }),
    /Uint8Array/i
  );

  // Cross-realm Uint8Array and shadowed buffer/Symbol.iterator copy cleanly via internal slots.
  const crossPayload = vm.runInNewContext('Uint8Array.from([65, 66, 67])');
  tx.addObject({ kind: 'chunk', bytes: crossPayload, meta: { tag: 'cross' } });

  const shadowed = Uint8Array.from([68, 69, 70]);
  let iterCalls = 0;
  Object.defineProperty(shadowed, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(shadowed, Symbol.iterator, {
    value() {
      iterCalls += 1;
      throw new Error('iterator must not be invoked');
    },
  });
  tx.addObject({ kind: 'chunk', bytes: shadowed, meta: { tag: 'shadowed' } });
  assert.equal(iterCalls, 0);

  const committed = tx.commit();
  assert.equal(committed.objects.length, 2);
});
