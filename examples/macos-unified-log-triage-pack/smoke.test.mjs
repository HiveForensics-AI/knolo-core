import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const fixturePath = path.join(here, 'fixtures/synthetic-unified-log.jsonl');
const buildScript = path.join(here, 'build.mjs');
const verifyScript = path.join(here, 'verify.mjs');

test('fixture contains only explicit synthetic Unified Log examples', () => {
  const records = readFileSync(fixturePath, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));

  assert.equal(records.length, 7);
  assert.ok(records.every((record) => record.fixture === 'synthetic'));
  assert.ok(
    records.every((record) => record.message.startsWith('SYNTHETIC SAMPLE:'))
  );
  assert.ok(records.every((record) => record.timestamp.endsWith('Z')));
  assert.ok(records.some((record) => record.message.includes('192.0.2.')));
  assert.ok(records.some((record) => record.message.includes('.invalid')));
  assert.ok(records.some((record) => record.message.includes('[REDACTED]')));
});

test('consecutive builds preserve a pre-existing external publisher sentinel', () => {
  const testRoot = mkdtempSync(path.join(os.tmpdir(), 'knolo-pack-sentinel-test-'));
  const externalPublisher = path.join(testRoot, 'existing-publisher');
  const externalKnolo = path.join(externalPublisher, '.knolo');
  const sentinelPath = path.join(externalKnolo, 'sentinel.txt');
  const sentinel = 'pre-existing publisher data; must remain untouched\n';

  mkdirSync(externalKnolo, { recursive: true });
  writeFileSync(sentinelPath, sentinel);
  try {
    for (let run = 1; run <= 2; run += 1) {
      const result = spawnSync(process.execPath, [buildScript], {
        cwd: repo,
        encoding: 'utf8',
        env: {
          ...process.env,
          KNOLO_PACK_PUBLISHER: externalPublisher,
        },
      });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.equal(readFileSync(sentinelPath, 'utf8'), sentinel);
    }
  } finally {
    rmSync(testRoot, { recursive: true, force: true });
  }
});

test('pack-specific receipt exports, verifies, and cites the pinned image offline', () => {
  const result = spawnSync(process.execPath, [verifyScript], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);

  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.verifyOk, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.citeVersion, 'knolo-verified-answer-v1');
  assert.equal(report.queryPublic, true);
});
