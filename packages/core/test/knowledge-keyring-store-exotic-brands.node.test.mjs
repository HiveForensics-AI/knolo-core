import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { DurableAuthorityKeyringStoreV5 } from '../dist/knowledge_keyring_v5.node.js';

test('DurableAuthorityKeyringStoreV5.open rejects reparented exotic built-in initial keyring', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-keyring-exotic-'));
  try {
    const file = path.join(dir, 'keyring.cbor');
    const reparented = new Date();
    Object.setPrototypeOf(reparented, Object.prototype);
    Object.assign(reparented, {
      version: 1,
      sequence: 1,
      keys: [],
      rotations: [],
    });
    assert.throws(
      () => DurableAuthorityKeyringStoreV5.open(file, reparented),
      /Malformed V5 authority keyring/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
