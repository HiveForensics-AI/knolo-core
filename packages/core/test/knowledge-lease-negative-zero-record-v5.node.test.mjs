import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DurableKnowledgeWriterLeaseV5 } from '../dist/node.js';

// JSON.stringify writes -0 as 0, so put the literal -0 in the file text.
function rewriteField(leasePath, field, literal) {
  const text = readFileSync(leasePath, 'utf8');
  const record = JSON.parse(text);
  const marker = '"__knolo_marker__"';
  record[field] = '__knolo_marker__';
  writeFileSync(leasePath, JSON.stringify(record).replace(marker, literal));
}

test('V5 writer lease rejects a stored record whose issuedAt is negative zero', () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-lease-neg-zero-'));
  const leasePath = join(dir, 'writer.lease');
  try {
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ttlMs: 60_000,
      now: () => 0,
    });
    try {
      rewriteField(leasePath, 'issuedAt', '-0');
      assert.throws(() => lease.assertActive(), /Malformed V5 writer lease/);
    } finally {
      // Even a failed release closes the record handle before Windows removes the directory.
      assert.throws(() => lease.release(), /Malformed V5 writer lease/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('V5 writer lease still accepts a stored record whose issuedAt is a real zero', () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-lease-zero-'));
  const leasePath = join(dir, 'writer.lease');
  try {
    const lease = DurableKnowledgeWriterLeaseV5.acquire(leasePath, {
      ttlMs: 60_000,
      now: () => 0,
    });
    try {
      rewriteField(leasePath, 'issuedAt', '0');
      assert.doesNotThrow(() => lease.assertActive());
    } finally {
      lease.release();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
