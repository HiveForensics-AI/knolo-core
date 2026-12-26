import assert from 'node:assert/strict';
import test from 'node:test';
import { runKarBenchmark } from '../bin/kar-benchmark.mjs';

test('runKarBenchmark rejects exotic built-in flags and sparse or NUL-byte args', () => {
  const exoticFlags = Object.setPrototypeOf(new Date(), Object.prototype);
  assert.throws(() => runKarBenchmark(['help'], exoticFlags), /flags must be an object/);

  const sparseArgs = new Array(1);
  assert.throws(() => runKarBenchmark(sparseArgs, {}), /dense NUL-free strings/);
  assert.throws(() => runKarBenchmark(['help\0'], {}), /dense NUL-free strings/);
});
