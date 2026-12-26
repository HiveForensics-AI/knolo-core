import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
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

test('V5 writer lease can be recovered after its owner stopped during a renewal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-lease-renew-stop-'));
  const leasePath = join(dir, 'knowledge.v5.lock');
  let now = 1000;
  const acquire = (ownerId) =>
    DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId,
      ttlMs: 100,
      now: () => now,
      recoverStale: true,
    });
  const { writeSync } = fs;
  let next;
  const stopped = acquire('writer-1');
  try {
    // The renewal ends before its bytes reach the file, as after a kill.
    fs.writeSync = () => {
      throw new Error('stopped');
    };
    syncBuiltinESMExports();
    try {
      assert.throws(() => stopped.renew(), /^Error: stopped$/);
    } finally {
      fs.writeSync = writeSync;
      syncBuiltinESMExports();
    }
    assert.throws(() => acquire('writer-2'), /still active until 1100/);
    now = 1100;
    next = acquire('writer-2');
    assert.equal(next.snapshot().ownerId, 'writer-2');
  } finally {
    next?.release();
    assert.throws(() => stopped.release()); // Closes the record handle.
    rmSync(dir, { recursive: true, force: true });
  }
});

test('V5 writer lease renewal leaves nothing of a longer old record', () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-lease-renew-short-'));
  const leasePath = join(dir, 'knowledge.v5.lock');
  try {
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ownerId: '작성자-1',
      ttlMs: 10_000_000,
      now: () => 5,
    });
    const first = readFileSync(leasePath, 'utf8');
    assert.deepEqual(lease.renew(1), { ...lease.snapshot(), expiresAt: 6 });
    const second = readFileSync(leasePath, 'utf8');
    assert.equal(second.length, first.length);
    assert.deepEqual(JSON.parse(second), lease.snapshot());
    lease.assertActive();
    lease.renew(1_000_000_000);
    assert.deepEqual(
      JSON.parse(readFileSync(leasePath, 'utf8')),
      lease.snapshot()
    );
    lease.release();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
