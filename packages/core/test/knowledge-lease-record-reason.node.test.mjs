import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { recoverStaleWriterLeaseV5 } from '../dist/node.js';

function withTempLease(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-lease-reason-'));
  try {
    fn(join(dir, 'writer.lease'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('recoverStaleWriterLeaseV5 names which field of a malformed lease record is wrong', () => {
  const valid = {
    version: 1,
    ownerId: 'writer-1',
    token: 'tok-1',
    issuedAt: 100,
    expiresAt: 200,
  };

  const cases = [
    ['[]', /Malformed V5 writer lease: .+\. Record must be a JSON object\./],
    [
      JSON.stringify({ ...valid, version: 2 }),
      /Malformed V5 writer lease: .+\. version must be 1\./,
    ],
    [
      JSON.stringify({ ...valid, ownerId: '' }),
      /Malformed V5 writer lease: .+\. ownerId must be a non-empty string\./,
    ],
    [
      JSON.stringify({ ...valid, token: '' }),
      /Malformed V5 writer lease: .+\. token must be a non-empty string\./,
    ],
    [
      '{"version":1,"ownerId":"writer-1","token":"tok-1","issuedAt":-0,"expiresAt":200}',
      /Malformed V5 writer lease: .+\. issuedAt must be a non-negative safe integer \(not -0\)\./,
    ],
    [
      JSON.stringify({ ...valid, issuedAt: -5 }),
      /Malformed V5 writer lease: .+\. issuedAt must be a non-negative safe integer \(not -0\)\./,
    ],
    [
      JSON.stringify({ ...valid, expiresAt: 'later' }),
      /Malformed V5 writer lease: .+\. expiresAt must be a safe integer\./,
    ],
    [
      JSON.stringify({ ...valid, issuedAt: 200, expiresAt: 200 }),
      /Malformed V5 writer lease: .+\. expiresAt must be greater than issuedAt\./,
    ],
  ];

  for (const [body, pattern] of cases) {
    withTempLease((leasePath) => {
      writeFileSync(leasePath, body, 'utf8');
      assert.throws(() => recoverStaleWriterLeaseV5(leasePath, 1000), pattern);
    });
  }
});
