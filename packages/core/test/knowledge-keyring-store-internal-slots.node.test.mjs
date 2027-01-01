import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DurableAuthorityKeyringStoreV5 } from '../dist/node.js';

const TEST_PUB_KEY = new Uint8Array(32).fill(7);

test('DurableAuthorityKeyringStoreV5 copies key bytes via internal TypedArray slots without calling Symbol.iterator', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-slots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const pub = new Uint8Array(TEST_PUB_KEY);
  let iteratorCalls = 0;
  Object.defineProperty(pub, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(pub, 'byteOffset', {
    get() {
      return 999999;
    },
  });
  Object.defineProperty(pub, 'byteLength', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(pub, Symbol.iterator, {
    value() {
      iteratorCalls += 1;
      throw new Error('custom iterator should not be called');
    },
  });

  const filePath = join(dir, 'keyring.v5');
  const store = DurableAuthorityKeyringStoreV5.open(filePath, {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'publisher',
        keyId: 'k1',
        algorithm: 'ed25519',
        publicKey: pub,
      },
    ],
    rotations: [],
  });
  try {
    assert.equal(iteratorCalls, 0);
    assert.deepEqual(store.snapshot().keys[0].publicKey, TEST_PUB_KEY);
  } finally {
    store.close();
  }
});

test('DurableAuthorityKeyringStoreV5 rejects detached publicKey even when buffer property is shadowed', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-detached-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const ab = new ArrayBuffer(TEST_PUB_KEY.byteLength);
  const pub = new Uint8Array(ab);
  pub.set(TEST_PUB_KEY);
  structuredClone(ab, { transfer: [ab] });

  Object.defineProperty(pub, 'buffer', {
    get() {
      return TEST_PUB_KEY.buffer;
    },
  });

  const filePath = join(dir, 'keyring.v5');
  assert.throws(
    () =>
      DurableAuthorityKeyringStoreV5.open(filePath, {
        version: 1,
        sequence: 0,
        keys: [
          {
            version: 1,
            principal: 'publisher',
            keyId: 'k1',
            algorithm: 'ed25519',
            publicKey: pub,
          },
        ],
        rotations: [],
      }),
    /key|Uint8Array|byte|Malformed/i
  );
});
