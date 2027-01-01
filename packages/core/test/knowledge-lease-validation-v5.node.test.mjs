import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DurableKnowledgeWriterLeaseV5 } from '../dist/node.js';

test('V5 writer lease rejects non-string ownerId, invalid publication mode, non-function clock, and -0 timestamps', () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-lease-val-'));
  const leasePath = join(dir, 'writer.lease');
  try {
    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ttlMs: 1000,
          ownerId: 123,
        }),
      /owner ID must be a non-empty string/i
    );
    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ttlMs: 1000,
          publication: 'invalid',
        }),
      /publication must be auto, symlink, or hardlink/i
    );
    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ttlMs: 1000,
          now: 123,
        }),
      /clock must be a function/i
    );
    assert.throws(
      () =>
        DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
          ttlMs: 1000,
          now: () => -0,
        }),
      /non-negative safe integer/i
    );

    // Valid options with clock returning 0 still acquire and release cleanly.
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ttlMs: 1000,
      ownerId: 'writer-1',
      now: () => 0,
      publication: 'auto',
    });
    assert.equal(lease.snapshot().issuedAt, 0);
    lease.release();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
