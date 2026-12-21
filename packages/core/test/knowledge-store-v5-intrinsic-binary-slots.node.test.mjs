import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

function makeImage(text) {
  return createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode(text), meta: {} }],
  });
}

test('DurableKnowledgeImageStoreV5.open copies initial bytes from intrinsic TypedArray slots', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-slots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const initial = makeImage('store-intrinsic-slots');

  // Shadowed length/iterator on the instance must not change the copied bytes.
  const disguised = new Uint8Array(initial.bytes);
  Object.defineProperties(disguised, {
    length: { value: 1 },
    [Symbol.iterator]: {
      value: function* () {
        yield 0;
      },
    },
  });
  const storeA = DurableKnowledgeImageStoreV5.open(join(dir, 'a.v5'), disguised);
  try {
    assert.deepEqual(storeA.snapshot().bytes, initial.bytes);
  } finally {
    storeA.close();
  }

  // Shadowed accessors on a subclass prototype must be ignored too.
  const customProto = Object.create(Uint8Array.prototype);
  Object.defineProperties(customProto, {
    length: { get: () => 1 },
    byteLength: { get: () => 1 },
    byteOffset: { get: () => 0 },
    buffer: { get: () => new ArrayBuffer(1) },
  });
  const subclassed = new Uint8Array(initial.bytes);
  Object.setPrototypeOf(subclassed, customProto);
  const storeB = DurableKnowledgeImageStoreV5.open(join(dir, 'b.v5'), subclassed);
  try {
    assert.deepEqual(storeB.snapshot().bytes, initial.bytes);
  } finally {
    storeB.close();
  }
});

test('DurableKnowledgeImageStoreV5.open hashes a subarray view by its own range', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-view-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const initial = makeImage('store-view-range');
  const backing = new Uint8Array(initial.bytes.length + 2);
  backing.set(initial.bytes, 1);
  const view = backing.subarray(1, backing.length - 1);
  const store = DurableKnowledgeImageStoreV5.open(join(dir, 'view.v5'), view);
  try {
    assert.deepEqual(store.snapshot().bytes, initial.bytes);
  } finally {
    store.close();
  }
});

test('DurableKnowledgeImageStoreV5.open fails closed on a Proxy-wrapped TypedArray', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-proxy-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const initial = makeImage('store-proxy');
  const proxied = new Proxy(new Uint8Array(initial.bytes), {
    get: () => 0,
  });
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(join(dir, 'proxy.v5'), proxied),
    /initial image/i
  );
});
