import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

function makeImage() {
  return createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('node-store-v5'), meta: {} },
    ],
  });
}

test('DurableKnowledgeImageStoreV5.open rejects exotic built-ins in options/initial and bad directory/surrogate paths', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-s-core-a-storenode-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const initial = makeImage();

  for (const badPath of [
    `${dir}/`,
    `${dir}\\`,
    `${dir}/.`,
    `${dir}\\..`,
    '.',
    '..',
    join(dir, 'bad-\uD800.v5'),
  ]) {
    assert.throws(
      () => DurableKnowledgeImageStoreV5.open(badPath, initial),
      /filePath|directory/i,
    );
  }

  // Prototype-stripped / tag-spoofed Errors, arguments, WeakRef rejected as options (#2041)
  const strippedErr = Object.assign(new Error('x'), {});
  Object.setPrototypeOf(strippedErr, null);
  const tagSpoofedErr = Object.assign(new Error('x'), {});
  Object.setPrototypeOf(tagSpoofedErr, null);
  Object.defineProperty(tagSpoofedErr, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = (function () { return arguments; })();
  const weakRefObj = new WeakRef({});
  Object.setPrototypeOf(weakRefObj, null);

  for (const badOpts of [strippedErr, tagSpoofedErr, argsObj, weakRefObj]) {
    const p = join(dir, 'opts.v5');
    assert.throws(
      () => DurableKnowledgeImageStoreV5.open(p, initial, badOpts),
      /plain object/i,
    );
    assert.equal(existsSync(`${p}.lock`), false);
  }

  // Prototype-stripped Error with .bytes rejected as initial image
  const strippedInitial = Object.assign(new Error('x'), { bytes: initial.bytes });
  Object.setPrototypeOf(strippedInitial, null);
  const initPath = join(dir, 'init-exotic.v5');
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(initPath, strippedInitial),
    /initial image/i,
  );
  assert.equal(existsSync(`${initPath}.lock`), false);
});

test('DurableKnowledgeImageStoreV5.open reads intrinsic TypedArray slots ignoring Symbol.iterator/buffer shadows and accepts cross-realm inputs', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-s-core-a-storeslots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const initial = makeImage();

  // Shadowed Symbol.iterator and buffer/byteOffset/byteLength on initial Uint8Array ignored via intrinsic slots
  const padded = new Uint8Array(initial.bytes.length + 4);
  padded.set(initial.bytes, 2);
  const sub = padded.subarray(2, 2 + initial.bytes.length);
  Object.defineProperty(sub, Symbol.iterator, {
    value() {
      throw new Error('iterator must not be invoked');
    },
    configurable: true,
  });
  Object.defineProperty(sub, 'buffer', { value: new ArrayBuffer(1), configurable: true });
  Object.defineProperty(sub, 'byteOffset', { value: 0, configurable: true });
  Object.defineProperty(sub, 'byteLength', { value: 1, configurable: true });

  const slotPath = join(dir, 'slot.v5');
  const store = DurableKnowledgeImageStoreV5.open(slotPath, sub);
  try {
    assert.equal(store.stateRoot, initial.stateRoot);
  } finally {
    store.close();
  }

  // Cross-realm options and cross-realm Uint8Array accepted
  const crossOpts = vm.runInNewContext('({})');
  const crossBytes = vm.runInNewContext(`new Uint8Array(${JSON.stringify([...initial.bytes])})`);
  const crossPath = join(dir, 'cross.v5');
  const crossStore = DurableKnowledgeImageStoreV5.open(crossPath, crossBytes, crossOpts);
  try {
    assert.equal(crossStore.stateRoot, initial.stateRoot);
  } finally {
    crossStore.close();
  }

  // Detached ArrayBuffer with shadowed .buffer rejected (Node 20 & 22 safe)
  const ab = new ArrayBuffer(16);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  Object.defineProperty(detached, 'buffer', { value: new ArrayBuffer(16), configurable: true });
  const detPath = join(dir, 'detached.v5');
  assert.throws(() => DurableKnowledgeImageStoreV5.open(detPath, detached), /initial image/i);
  assert.equal(existsSync(`${detPath}.lock`), false);
});
