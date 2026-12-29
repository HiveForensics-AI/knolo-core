import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkRestoreEvidence } from './check.mjs';

const fixture = JSON.parse(
  readFileSync(new URL('./fixture.json', import.meta.url), 'utf8')
);
const copy = () => structuredClone(fixture);

test('accepts a continuous chain with matching and timely drill evidence', () => {
  assert.deepEqual(checkRestoreEvidence(copy()), {
    ok: true,
    target: 'incremental-02',
    findings: [],
  });
  const edge = copy();
  edge.maxBackupAgeMs = 6 * 60 * 60 * 1000;
  edge.maxDrillAgeMs = 4 * 60 * 60 * 1000;
  assert.equal(checkRestoreEvidence(edge).ok, true);
});

test('reports stale and mismatched or failed drills independently', () => {
  const input = copy();
  input.maxBackupAgeMs = 1;
  input.maxDrillAgeMs = 1;
  input.drill.backupId = 'full-01';
  input.drill.success = false;
  assert.deepEqual(checkRestoreEvidence(input).findings, [
    'backup-stale',
    'drill-stale',
    'drill-failed',
    'drill-target-mismatch',
  ]);
  input.drill.backupId = 'incremental-02';
  input.drill.sha256 = 'a'.repeat(64);
  assert.ok(
    checkRestoreEvidence(input).findings.includes('drill-target-mismatch')
  );
});

test('rejects broken chains, duplicates and invalid temporal evidence', () => {
  const broken = copy();
  broken.chain[1].parentId = 'missing';
  assert.throws(() => checkRestoreEvidence(broken), /continuous/);
  const duplicate = copy();
  duplicate.chain[1].id = duplicate.chain[0].id;
  assert.throws(() => checkRestoreEvidence(duplicate), /invalid backup/);
  const future = copy();
  future.drill.completedAt = '2026-12-14T00:00:00.000Z';
  assert.throws(() => checkRestoreEvidence(future), /valid range/);
  const impossible = copy();
  impossible.now = '2026-02-29T12:00:00.000Z';
  assert.throws(() => checkRestoreEvidence(impossible), /valid UTC/);
  const before = copy();
  before.drill.completedAt = '2026-12-13T05:00:00.000Z';
  assert.throws(() => checkRestoreEvidence(before), /valid range/);
});
