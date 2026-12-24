import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DurableKnowledgeWriterLeaseV5 } from '../dist/node.js';

test('DurableKnowledgeWriterLeaseV5.acquire rejects stripped WeakRef, FinalizationRegistry, and revoked Proxy options', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'knolo-lease-weakref-'));
  try {
    const leasePath = path.join(dir, 'writer.lease.json');

    const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
    strippedWeakRef.ttlMs = 5000;
    assert.throws(
      () => DurableKnowledgeWriterLeaseV5.acquire(leasePath, strippedWeakRef),
      /options are required/i
    );

    const strippedFinReg = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    strippedFinReg.ttlMs = 5000;
    assert.throws(
      () => DurableKnowledgeWriterLeaseV5.acquire(leasePath, strippedFinReg),
      /options are required/i
    );

    const revoked = Proxy.revocable({ ttlMs: 5000 }, {});
    revoked.revoke();
    assert.throws(
      () => DurableKnowledgeWriterLeaseV5.acquire(leasePath, revoked.proxy),
      /options are required/i
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
