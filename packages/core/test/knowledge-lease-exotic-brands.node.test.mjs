import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { DurableKnowledgeWriterLeaseV5 } from '../dist/node.js';

test('DurableKnowledgeWriterLeaseV5 snapshots options once and rejects exotic built-ins and inherited fields', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'knolo-lease-exotic-'));
  try {
    const leasePath = path.join(dir, 'writer.lease.json');

    const strippedDate = new Date();
    Object.setPrototypeOf(strippedDate, Object.prototype);
    strippedDate.ownerId = 'writer-1';
    strippedDate.ttlMs = 5000;
    assert.throws(
      () => DurableKnowledgeWriterLeaseV5.acquire(leasePath, strippedDate),
      /options are required/i
    );

    const crossRealmMap = vm.runInNewContext('new Map()');
    Object.setPrototypeOf(crossRealmMap, Object.prototype);
    crossRealmMap.ownerId = 'writer-1';
    crossRealmMap.ttlMs = 5000;
    assert.throws(
      () => DurableKnowledgeWriterLeaseV5.acquire(leasePath, crossRealmMap),
      /options are required/i
    );

    // Single-read TOCTOU: token getter is read once during snapshot, never mutated after validation
    let tokenReads = 0;
    const toctouOpts = { ownerId: 'writer-1', ttlMs: 5000 };
    Object.defineProperty(toctouOpts, 'token', {
      enumerable: true,
      get() {
        tokenReads += 1;
        return tokenReads === 1 ? 'safe-token-1' : '../escaped';
      },
    });
    const acquired = DurableKnowledgeWriterLeaseV5.acquire(
      leasePath,
      toctouOpts
    );
    try {
      assert.equal(tokenReads, 1);
      assert.equal(acquired.snapshot().token, 'safe-token-1');
    } finally {
      acquired.release();
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
