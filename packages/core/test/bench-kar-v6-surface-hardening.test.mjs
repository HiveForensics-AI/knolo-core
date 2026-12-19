import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  median,
  parseBenchKarV6SurfaceArgs,
  runKarV6SurfaceBenchmark,
  time,
} from '../../../scripts/bench-kar-v6-surface.mjs';

test('importing bench-kar-v6-surface.mjs does not execute benchmark at import time', () => {
  assert.equal(typeof median, 'function');
  assert.equal(typeof time, 'function');
  assert.equal(typeof parseBenchKarV6SurfaceArgs, 'function');
  assert.equal(typeof runKarV6SurfaceBenchmark, 'function');
});

test('median computes exact even-length and odd-length medians and rejects invalid/sparse/revoked inputs', () => {
  assert.equal(median([10, 20]), 15);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([5, 1, 9]), 5);
  assert.equal(Object.is(median([-0, -0]), -0), false);

  assert.throws(() => median([]), RangeError);
  assert.throws(() => median([1, NaN]), RangeError);
  assert.throws(() => median([1, Infinity]), RangeError);
  assert.throws(() => median([1, -Infinity]), RangeError);
  assert.throws(() => median('not-array'), TypeError);

  const sparse = new Array(2);
  sparse[0] = 1;
  assert.throws(() => median(sparse), RangeError);

  const revoked = Proxy.revocable([1, 2], {});
  revoked.revoke();
  assert.throws(() => median(revoked.proxy), TypeError);
});

test('time validates callback, iteration count, and returned sample values', () => {
  let count = 0;
  const values = [2, 4, 6, 8];
  const result = time(() => values[count++], 4);
  assert.equal(result, 5);

  assert.throws(() => time('not-a-fn', 2), TypeError);
  for (const bad of [0, -1, -0, 1.5, NaN, Infinity, '3']) {
    assert.throws(() => time(() => 1, bad), RangeError);
  }
  assert.throws(() => time(() => NaN, 2), RangeError);
  assert.throws(() => time(() => -1, 2), RangeError);
  assert.throws(() => time(() => -0, 2), RangeError);
  assert.throws(() => time(() => Infinity, 2), RangeError);
});

test('parseBenchKarV6SurfaceArgs validates CLI flags, reps bounds, and output path', () => {
  const defaults = parseBenchKarV6SurfaceArgs([]);
  assert.equal(defaults.reps, 30);
  assert.equal(defaults.output, null);

  const parsed = parseBenchKarV6SurfaceArgs([
    '--reps',
    '5',
    '--output',
    '/tmp/v6-surface.json',
  ]);
  assert.equal(parsed.reps, 5);
  assert.equal(parsed.output, path.resolve('/tmp/v6-surface.json'));

  assert.throws(() => parseBenchKarV6SurfaceArgs('bad'), TypeError);
  assert.throws(
    () => parseBenchKarV6SurfaceArgs(['--unknown', '1']),
    RangeError
  );
  assert.throws(() => parseBenchKarV6SurfaceArgs(['--reps']), RangeError);
  assert.throws(() => parseBenchKarV6SurfaceArgs(['--reps', '0']), RangeError);
  assert.throws(
    () => parseBenchKarV6SurfaceArgs(['--reps', '100001']),
    RangeError
  );
  assert.throws(
    () => parseBenchKarV6SurfaceArgs(['--reps', '2', '--reps', '3']),
    RangeError
  );
  assert.throws(() => parseBenchKarV6SurfaceArgs(['--output', '']), RangeError);
  assert.throws(
    () => parseBenchKarV6SurfaceArgs(['--output', 'bad\0file.json']),
    RangeError
  );
  assert.throws(
    () => parseBenchKarV6SurfaceArgs(['--output', '--reps']),
    RangeError
  );
});

test('runKarV6SurfaceBenchmark runs end-to-end with small reps and writes nested output file', () => {
  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-bench-v6-surface-')
  );
  try {
    const outFile = path.join(tmpDir, 'nested', 'v6-surface.json');
    const report = runKarV6SurfaceBenchmark({
      reps: 2,
      output: outFile,
      silent: true,
    });
    assert.equal(report.reps, 2);
    assert.equal(report.nodes, 3);
    assert.equal(report.relations, 2);
    assert.equal(report.status, 'SATISFIED');
    assert.equal(Number.isFinite(report.compileMs), true);
    assert.equal(Number.isFinite(report.sessionMs), true);
    assert.equal(Number.isFinite(report.warmEvalMs), true);
    assert.equal(Number.isFinite(report.coldVerifyMs), true);
    assert.equal(fs.existsSync(outFile), true);
    const written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.equal(written.status, 'SATISFIED');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
