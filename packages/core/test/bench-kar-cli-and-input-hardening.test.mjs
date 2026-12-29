import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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

test('v2 hardening: readStrictArray setter-only get guard, output flag whitespace, options, duplicates, and bounds', () => {
  // Setter-only accessor must not leak Object.prototype.get
  const arr = [];
  Object.defineProperty(arr, 0, {
    set() {},
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(Object.prototype, 'get', {
    value: () => 42,
    configurable: true,
    writable: true,
  });
  try {
    assert.throws(() => percentile(arr, 50), RangeError);
  } finally {
    delete Object.prototype.get;
  }

  // Flag-like output paths with leading whitespace or single dash
  assert.throws(() => parseBenchKarArgs(['--output', '  --sizes']), RangeError);
  assert.throws(() => parseBenchKarArgs(['--output', '-h']), RangeError);

  // Duplicate sizes in both CLI and API, duplicate families in API
  assert.throws(() => parseBenchKarArgs(['--sizes', '4,4']), RangeError);
  assert.throws(
    () => parseBenchKarArgs(['--families', 'chain-degree-1,chain-degree-1']),
    RangeError
  );
  assert.throws(() => runKarBenchmark({ sizes: [4, 4] }), RangeError);
  assert.throws(
    () =>
      runKarBenchmark({
        sizes: [4],
        families: ['chain-degree-1', 'chain-degree-1'],
      }),
    RangeError
  );

  // Upper bounds on count and reps
  assert.throws(() => build(1_000_001, 1), RangeError);
  assert.throws(() => repsFor(1_000_001), RangeError);
  assert.throws(() => parseBenchKarArgs(['--sizes', '1000001']), RangeError);
  assert.throws(() => parseBenchKarArgs(['--reps', '10001']), RangeError);
  assert.throws(
    () => runKarBenchmark({ sizes: [4], reps: 10_001 }),
    RangeError
  );

  // Options object hardening: reject arrays, revoked Proxy, non-boolean silent
  assert.throws(() => runKarBenchmark([]), TypeError);
  const revokedOpts = Proxy.revocable({}, {});
  revokedOpts.revoke();
  assert.throws(() => runKarBenchmark(revokedOpts.proxy), TypeError);
  assert.throws(
    () => runKarBenchmark({ sizes: [4], silent: 'yes' }),
    TypeError
  );
});

test('CLI subprocess smoke test executes bench-kar.mjs via isMainModule()', () => {
  const scriptPath = fileURLToPath(
    new URL('../scripts/bench-kar.mjs', import.meta.url)
  );
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-bench-kar-cli-'));
  try {
    const outFile = path.join(tmpDir, 'cli-benchmarks.json');
    const res = spawnSync(
      process.execPath,
      [
        scriptPath,
        '--sizes',
        '4',
        '--families',
        'chain-degree-1',
        '--reps',
        '1',
        '--output',
        outFile,
      ],
      { encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr || res.stdout);
    assert.equal(fs.existsSync(outFile), true);
    const written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.equal(written.results.length, 1);
    assert.equal(written.results[0].nodes, 4);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v3 hardening: readStrictArray Proxy get traps, length bounds/TOCTOU, and readOption prototype/null-proto safety', () => {
  // Legitimate Proxy get trap must be honored
  const scaled = new Proxy([1, 2, 3], {
    get(target, prop, receiver) {
      if (prop === '0' || prop === '1' || prop === '2') {
        return Reflect.get(target, prop, receiver) * 10;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(percentile(scaled, 50), 20);

  // Throwing Proxy get trap and getOwnPropertyDescriptor trap
  const throwingGet = new Proxy([1, 2], {
    get(target, prop, receiver) {
      if (prop === '0') throw new Error('get trap boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => percentile(throwingGet, 50), TypeError);

  const throwingHasOwn = new Proxy([1, 2], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') throw new Error('descriptor trap boom');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(() => percentile(throwingHasOwn, 50), TypeError);

  // Length exceeding uint32 max (0xffffffff)
  const hugeLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 0x100000000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => percentile(hugeLen, 50), RangeError);

  // TOCTOU length mutation during element read
  const mutating = [1, 2];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutating.push(99);
      return 1;
    },
  });
  assert.throws(() => percentile(mutating, 50), RangeError);

  // readOption: throwing getter, throwing Proxy get trap, Object.prototype pollution, and Object.create(null)
  const throwingOpt = {};
  Object.defineProperty(throwingOpt, 'sizes', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('opt getter boom');
    },
  });
  assert.throws(() => runKarBenchmark(throwingOpt), TypeError);

  const throwingOptProxy = new Proxy(
    { sizes: [4] },
    {
      get() {
        throw new Error('opt proxy boom');
      },
    }
  );
  assert.throws(() => runKarBenchmark(throwingOptProxy), TypeError);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-bench-kar-v3-'));
  try {
    const outFile = path.join(tmpDir, 'out.json');
    Object.defineProperty(Object.prototype, 'silent', {
      value: 'not-a-boolean',
      configurable: true,
      writable: true,
    });
    Object.defineProperty(Object.prototype, 'reps', {
      value: -1,
      configurable: true,
      writable: true,
    });
    try {
      const report = runKarBenchmark({
        sizes: [4],
        families: ['chain-degree-1'],
        reps: 1,
        output: outFile,
      });
      assert.equal(report.results.length, 1);

      const nullProtoOpts = Object.assign(Object.create(null), {
        sizes: [4],
        families: ['chain-degree-1'],
        reps: 1,
        output: outFile,
        silent: true,
      });
      const nullReport = runKarBenchmark(nullProtoOpts);
      assert.equal(nullReport.results.length, 1);
    } finally {
      delete Object.prototype.silent;
      delete Object.prototype.reps;
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
