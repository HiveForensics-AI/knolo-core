import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  build,
  computeSpeedup,
  parseBenchKarArgs,
  percentile,
  repsFor,
  runKarBenchmark,
  summarize,
} from '../scripts/bench-kar.mjs';

test('importing bench-kar.mjs does not execute benchmark or pollute globalThis', () => {
  assert.equal(typeof parseBenchKarArgs, 'function');
  assert.equal(typeof runKarBenchmark, 'function');
  assert.equal('__karDigest' in globalThis, false);
});

test('percentile and summarize reject empty, sparse, revoked Proxy, and non-finite inputs and handle large arrays', () => {
  assert.throws(() => percentile([], 50), RangeError);
  assert.throws(() => percentile([1, NaN, 3], 50), RangeError);
  assert.throws(() => percentile([1, Infinity, 3], 50), RangeError);
  assert.throws(() => percentile([1, 2, 3], -1), RangeError);
  assert.throws(() => percentile([1, 2, 3], 101), RangeError);
  assert.throws(() => percentile([1, 2, 3], -0), RangeError);
  assert.throws(() => percentile([1, 2, 3], NaN), RangeError);

  const sparse = new Array(3);
  sparse[0] = 1;
  sparse[2] = 3;
  assert.throws(() => percentile(sparse, 50), RangeError);

  const revoked = Proxy.revocable([1, 2, 3], {});
  revoked.revoke();
  assert.throws(() => percentile(revoked.proxy, 50), TypeError);

  // Single-pass read + large array (no Math.max(...samples) stack overflow)
  const large = Array.from({ length: 150000 }, (_, i) => i * 0.001);
  const summary = summarize(large);
  assert.equal(summary.max, 149.999);
  assert.equal(Object.is(summarize([-0, 0]).p50, -0), false);
});

test('computeSpeedup avoids division-by-zero Infinity/NaN and validates inputs', () => {
  assert.equal(computeSpeedup(10, 2), 5);
  assert.equal(computeSpeedup(10, 0), null);
  assert.equal(computeSpeedup(0, 0), null);
  assert.equal(Object.is(computeSpeedup(0, 5), -0), false);
  assert.throws(() => computeSpeedup(-1, 2), RangeError);
  assert.throws(() => computeSpeedup(10, -0), RangeError);
  assert.throws(() => computeSpeedup(NaN, 2), RangeError);
  assert.throws(() => computeSpeedup(10, Infinity), RangeError);
});

test('build and repsFor validate count and degree bounds', () => {
  for (const bad of [0, 1, -1, -0, 1.5, NaN, Infinity, '10']) {
    assert.throws(() => build(bad, 1), RangeError);
  }
  for (const bad of [0, -1, -0, 1.5, NaN, Infinity, '1']) {
    assert.throws(() => build(5, bad), RangeError);
  }
  for (const bad of [0, -1, -0, 1.5, NaN, Infinity, '10']) {
    assert.throws(() => repsFor(bad), RangeError);
  }

  const g = build(4, 2);
  assert.equal(g.nodes.length, 4);
  assert.equal(g.anchor, 'n0');
  assert.equal(g.relations.length, 5);
  assert.equal(repsFor(100), 15);
  assert.equal(repsFor(1000), 9);
  assert.equal(repsFor(10000), 5);
  assert.equal(repsFor(50000), 3);
});

test('parseBenchKarArgs validates CLI flags, sizes, families, reps, and output path', () => {
  const defaults = parseBenchKarArgs([]);
  assert.deepEqual(defaults.sizes, [100, 1000, 10000, 50000]);
  assert.deepEqual(defaults.families, [
    'chain-degree-1',
    'local-degree-3-depth-4',
  ]);

  const parsed = parseBenchKarArgs([
    '--sizes',
    '4,8',
    '--families',
    'chain-degree-1',
    '--reps',
    '2',
    '--output',
    '/tmp/bench-kar-out.json',
  ]);
  assert.deepEqual(parsed.sizes, [4, 8]);
  assert.deepEqual(parsed.families, ['chain-degree-1']);
  assert.equal(parsed.reps, 2);
  assert.equal(parsed.output, path.resolve('/tmp/bench-kar-out.json'));

  assert.throws(() => parseBenchKarArgs('not-an-array'), TypeError);
  assert.throws(() => parseBenchKarArgs(['--unknown', '1']), RangeError);
  assert.throws(() => parseBenchKarArgs(['--sizes']), RangeError);
  assert.throws(() => parseBenchKarArgs(['--sizes', '1']), RangeError);
  assert.throws(
    () => parseBenchKarArgs(['--sizes', '4', '--sizes', '8']),
    RangeError
  );
  assert.throws(() => parseBenchKarArgs(['--families', 'bogus']), RangeError);
  assert.throws(() => parseBenchKarArgs(['--reps', '0']), RangeError);
  assert.throws(() => parseBenchKarArgs(['--output', '']), RangeError);
  assert.throws(
    () => parseBenchKarArgs(['--output', 'bad\0path.json']),
    RangeError
  );
  assert.throws(() => parseBenchKarArgs(['--output', '--sizes']), RangeError);
});

test('runKarBenchmark executes end-to-end on tiny graph and creates nested output directory', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-bench-kar-'));
  try {
    const outFile = path.join(tmpDir, 'nested', 'dir', 'benchmarks.json');
    const report = runKarBenchmark({
      sizes: [4],
      families: ['chain-degree-1'],
      reps: 1,
      output: outFile,
      silent: true,
    });
    assert.equal(report.results.length, 1);
    assert.equal(report.results[0].nodes, 4);
    assert.equal(report.results[0].certificateEqual, true);
    assert.equal(report.results[0].witnessesEqual, true);
    assert.equal(fs.existsSync(outFile), true);
    const written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.equal(written.results.length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
