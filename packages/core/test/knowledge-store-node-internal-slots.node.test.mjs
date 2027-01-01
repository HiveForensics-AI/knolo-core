import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

test('DurableKnowledgeImageStoreV5 rejects trailing-separator and dot directory paths without side effects', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-v5-store-path-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({ objects: [] });

  for (const badPath of [
    join(dir, 'nested') + '/',
    join(dir, 'nested') + '\\',
    '.',
    '..',
  ]) {
    assert.throws(
      () => DurableKnowledgeImageStoreV5.open(badPath, image),
      /directory path/i
    );
  }
  assert.deepEqual(readdirSync(dir), []);
});

test('DurableKnowledgeImageStoreV5 copies Uint8Array initial bytes via internal slots even when buffer/iterator are shadowed', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-v5-store-slots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({ objects: [] });
  const bytes = new Uint8Array(image.bytes);

  // Shadow buffer, byteOffset, byteLength, and Symbol.iterator on the Uint8Array instance.
  let iteratorCalls = 0;
  Object.defineProperty(bytes, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(bytes, 'byteOffset', {
    get() {
      return 999999;
    },
  });
  Object.defineProperty(bytes, 'byteLength', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(bytes, Symbol.iterator, {
    value() {
      iteratorCalls += 1;
      throw new Error('custom iterator should not be invoked');
    },
  });

  const storePath = join(dir, 'store.v5');
  const store = DurableKnowledgeImageStoreV5.open(storePath, bytes);
  try {
    assert.equal(iteratorCalls, 0);
    assert.equal(store.stateRoot, image.stateRoot);
  } finally {
    store.close();
  }

  // Cross-realm Uint8Array backed by a real buffer works cleanly via internal slots.
  const crossBytes = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(image.bytes),
  });
  const crossPath = join(dir, 'cross-store.v5');
  const crossStore = DurableKnowledgeImageStoreV5.open(crossPath, crossBytes);
  try {
    assert.equal(crossStore.stateRoot, image.stateRoot);
  } finally {
    crossStore.close();
  }
});

test('DurableKnowledgeImageStoreV5 rejects existing directory as filePath and releases lock', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-v5-store-dir-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const existingDir = join(dir, 'existing-dir');
  mkdirSync(existingDir);

  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(existingDir),
    /not a regular file/i
  );
  assert.equal(existsSync(`${existingDir}.lock`), false);
});
