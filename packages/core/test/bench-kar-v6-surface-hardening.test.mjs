import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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

test('v2 hardening: overflow-safe median, readStrictArray setter-only guard, output flags, and options validation', () => {
  // Overflow-safe even-length median
  assert.equal(median([Number.MAX_VALUE, Number.MAX_VALUE]), Number.MAX_VALUE);
  assert.equal(
    median([-Number.MAX_VALUE, -Number.MAX_VALUE]),
    -Number.MAX_VALUE
  );
  assert.equal(median([-Number.MAX_VALUE, Number.MAX_VALUE]), 0);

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
    assert.throws(() => median(arr), RangeError);
  } finally {
    delete Object.prototype.get;
  }

  // Flag-like output paths with whitespace or single dash
  assert.throws(
    () => parseBenchKarV6SurfaceArgs(['--output', '  --reps']),
    RangeError
  );
  assert.throws(
    () => parseBenchKarV6SurfaceArgs(['--output', '-h']),
    RangeError
  );

  // Options object hardening: reject arrays, revoked Proxy, non-boolean silent
  assert.throws(() => runKarV6SurfaceBenchmark([]), TypeError);
  const revokedOpts = Proxy.revocable({}, {});
  revokedOpts.revoke();
  assert.throws(() => runKarV6SurfaceBenchmark(revokedOpts.proxy), TypeError);
  assert.throws(
    () => runKarV6SurfaceBenchmark({ reps: 1, silent: 'true' }),
    TypeError
  );
});

test('CLI subprocess smoke test executes bench-kar-v6-surface.mjs via isMainModule()', () => {
  const scriptPath = fileURLToPath(
    new URL('../../../scripts/bench-kar-v6-surface.mjs', import.meta.url)
  );
  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-bench-v6-surface-cli-')
  );
  try {
    const outFile = path.join(tmpDir, 'cli-v6-surface.json');
    const res = spawnSync(
      process.execPath,
      [scriptPath, '--reps', '1', '--output', outFile],
      { encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr || res.stdout);
    assert.equal(fs.existsSync(outFile), true);
    const written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    assert.equal(written.status, 'SATISFIED');
    assert.equal(written.reps, 1);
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
  assert.equal(median(scaled), 20);

  // Throwing Proxy get trap and getOwnPropertyDescriptor trap
  const throwingGet = new Proxy([1, 2], {
    get(target, prop, receiver) {
      if (prop === '0') throw new Error('get trap boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => median(throwingGet), TypeError);

  const throwingHasOwn = new Proxy([1, 2], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') throw new Error('descriptor trap boom');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(() => median(throwingHasOwn), TypeError);

  // Length exceeding uint32 max (0xffffffff)
  const hugeLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 0x100000000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => median(hugeLen), RangeError);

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
  assert.throws(() => median(mutating), RangeError);

  // readOption: throwing getter, throwing Proxy get trap, Object.prototype pollution, and Object.create(null)
  const throwingOpt = {};
  Object.defineProperty(throwingOpt, 'reps', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('opt getter boom');
    },
  });
  assert.throws(() => runKarV6SurfaceBenchmark(throwingOpt), TypeError);

  const throwingOptProxy = new Proxy(
    { reps: 1 },
    {
      get() {
        throw new Error('opt proxy boom');
      },
    }
  );
  assert.throws(() => runKarV6SurfaceBenchmark(throwingOptProxy), TypeError);

  Object.defineProperty(Object.prototype, 'output', {
    value: '--bad-flag',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'silent', {
    value: 'not-a-boolean',
    configurable: true,
    writable: true,
  });
  try {
    const report = runKarV6SurfaceBenchmark({ reps: 1 });
    assert.equal(report.status, 'SATISFIED');
    assert.equal(report.reps, 1);

    const nullProtoOpts = Object.assign(Object.create(null), {
      reps: 1,
      silent: true,
    });
    const nullReport = runKarV6SurfaceBenchmark(nullProtoOpts);
    assert.equal(nullReport.status, 'SATISFIED');
    assert.equal(nullReport.reps, 1);
  } finally {
    delete Object.prototype.output;
    delete Object.prototype.silent;
  }
});
