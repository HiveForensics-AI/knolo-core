import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { DurableAuthorityKeyringStoreV5 } from '../dist/node.js';

function makeKeyring() {
  return {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-1',
        algorithm: 'Ed25519',
        publicKey: Uint8Array.from({ length: 32 }, (_, i) => i + 1),
        notBefore: 0,
      },
    ],
    rotations: [],
  };
}

test('DurableAuthorityKeyringStoreV5 rejects exotic built-ins, dot-segment/lone-surrogate paths, and mutating keys arrays', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-s-core-a-keyring-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const valid = makeKeyring();

  for (const badPath of [`${dir}/.`, `${dir}\\..`, join(dir, 'bad-\uD800.v5')]) {
    assert.throws(
      () => DurableAuthorityKeyringStoreV5.open(badPath, valid),
      /filePath|directory/i,
    );
  }

  // Prototype-stripped / tag-spoofed Errors, arguments, WeakRef rejected (#2041)
  const strippedError = Object.assign(new Error('x'), valid);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), valid);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign((function () { return arguments; })(), valid);
  const weakRefObj = Object.assign(new WeakRef({}), valid);
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    const p = join(dir, 'exotic.v5');
    assert.throws(
      () => DurableAuthorityKeyringStoreV5.open(p, exotic),
      /Malformed V5 authority keyring/i,
    );
    assert.equal(existsSync(`${p}.lock`), false);
  }

  // Mid-loop keys.length mutation rejected
  const mutKeys = [valid.keys[0], valid.keys[0]];
  Object.defineProperty(mutKeys, 0, {
    enumerable: true,
    get() {
      mutKeys.length = 1;
      return valid.keys[0];
    },
  });
  const mutPath = join(dir, 'mut.v5');
  assert.throws(
    () => DurableAuthorityKeyringStoreV5.open(mutPath, { ...valid, keys: mutKeys }),
    /Malformed V5 authority keyring/i,
  );
  assert.equal(existsSync(`${mutPath}.lock`), false);
});

test('DurableAuthorityKeyringStoreV5 copies publicKey via intrinsic slots ignoring Symbol.iterator/buffer shadows and accepts cross-realm keyring', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-s-core-a-keyslots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const valid = makeKeyring();

  // Shadowed Symbol.iterator and buffer/byteOffset/byteLength on publicKey ignored via intrinsic slots
  const padded = new Uint8Array(36);
  padded.set(valid.keys[0].publicKey, 2);
  const sub = padded.subarray(2, 34);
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
  const store = DurableAuthorityKeyringStoreV5.open(slotPath, {
    ...valid,
    keys: [{ ...valid.keys[0], publicKey: sub }],
  });
  try {
    assert.deepEqual([...store.snapshot().keys[0].publicKey], [...valid.keys[0].publicKey]);
  } finally {
    store.close();
  }

  // Cross-realm plain keyring + Uint8Array accepted
  const crossKeyring = vm.runInNewContext(`({
    version: 1,
    sequence: 0,
    keys: [{
      version: 1,
      principal: 'root',
      keyId: 'root-1',
      algorithm: 'Ed25519',
      publicKey: new Uint8Array(${JSON.stringify([...valid.keys[0].publicKey])}),
      notBefore: 0,
    }],
    rotations: [],
  })`);
  const crossPath = join(dir, 'cross.v5');
  const crossStore = DurableAuthorityKeyringStoreV5.open(crossPath, crossKeyring);
  try {
    assert.equal(crossStore.snapshot().keys[0].keyId, 'root-1');
  } finally {
    crossStore.close();
  }
});
