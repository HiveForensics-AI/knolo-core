import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.resolve(here, '../scripts/bench-ceg.mjs');
const scriptUrl = pathToFileURL(scriptPath).href;

test('importing bench-ceg.mjs exposes helpers without running the full benchmark at import time', async () => {
  const mod = await import(scriptUrl);
  assert.equal(typeof mod.parseBenchCegArgs, 'function');
  assert.equal(typeof mod.sourceFor, 'function');
  assert.equal(typeof mod.utf8ByteLength, 'function');
  assert.equal(typeof mod.runCegBenchmark, 'function');
  assert.equal(typeof mod.isMainModule, 'function');
});

test('utf8ByteLength counts UTF-8 bytes rather than UTF-16 code units', async () => {
  const { utf8ByteLength } = await import(scriptUrl);
  assert.equal(utf8ByteLength('hello'), 5);
  assert.equal(utf8ByteLength('caf\u00e9'), 5);
  assert.equal(utf8ByteLength('\u{1F600}'), 4);
  assert.throws(() => utf8ByteLength(123), TypeError);
});

test('sourceFor validates count and evidenceId strictly', async () => {
  const { sourceFor } = await import(scriptUrl);
  assert.throws(() => sourceFor(0, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(-0, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(-5, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(Number.NaN, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(1.5, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(2, ''), TypeError);
  assert.throws(() => sourceFor(2, '   '), TypeError);
  assert.throws(() => sourceFor(2, null), TypeError);

  const src = sourceFor(3, 'ev-1');
  assert.equal(Object.keys(src.concepts).length, 3);
  assert.equal(src.relations.length, 2);
  assert.equal(src.bindings.length, 3);
});

test('parseBenchCegArgs rejects unknown, duplicate, missing-value, non-string/invalid-size, and invalid-output options', async () => {
  const { parseBenchCegArgs } = await import(scriptUrl);
  assert.throws(() => parseBenchCegArgs(['--bogus']), /Unknown option/);
  assert.throws(
    () => parseBenchCegArgs(['--sizes', '10', '--sizes', '20']),
    /Duplicate option/
  );
  assert.throws(() => parseBenchCegArgs(['--sizes']), /Missing value/);
  assert.throws(() => parseBenchCegArgs(['--sizes', '0']), /Invalid --sizes/);
  assert.throws(() => parseBenchCegArgs(['--sizes', '-5']), /Invalid --sizes/);
  assert.throws(
    () => parseBenchCegArgs(['--sizes', 123]),
    (err) => err instanceof RangeError && /Invalid --sizes/.test(err.message)
  );
  assert.throws(
    () => parseBenchCegArgs(['--sizes', null]),
    (err) => err instanceof RangeError && /Invalid --sizes/.test(err.message)
  );
  assert.throws(
    () => parseBenchCegArgs(['--rebuild-size', '1']),
    /Invalid --rebuild-size/
  );
  assert.throws(
    () => parseBenchCegArgs(['--output', '   ']),
    /Invalid --output/
  );
  assert.throws(
    () => parseBenchCegArgs(['--output', '--sizes']),
    /Invalid --output/
  );
  assert.throws(
    () => parseBenchCegArgs(['--output', '-h']),
    (err) => err instanceof RangeError && /Invalid --output/.test(err.message)
  );
  assert.throws(
    () => parseBenchCegArgs(['--output', '-o']),
    (err) => err instanceof RangeError && /Invalid --output/.test(err.message)
  );
  assert.throws(
    () => parseBenchCegArgs(['--bogus', '--help']),
    /Unknown option/
  );
  assert.deepEqual(parseBenchCegArgs(['--help']), { help: true });
});

test('runCegBenchmark rejects null and non-object options with TypeError', async () => {
  const { runCegBenchmark } = await import(scriptUrl);
  assert.throws(() => runCegBenchmark(null), TypeError);
  assert.throws(() => runCegBenchmark('bad'), TypeError);
  assert.throws(() => runCegBenchmark(42), TypeError);
  assert.throws(() => runCegBenchmark([]), TypeError);
});

test('bench-ceg CLI creates missing output parent directories and writes valid report JSON including rebuildSize', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'bench-ceg-test-'));
  try {
    const outPath = path.join(base, 'nested', 'dir', 'ceg-bench.json');
    execFileSync(
      process.execPath,
      [scriptPath, '--sizes', '5', '--rebuild-size', '5', '--output', outPath],
      { encoding: 'utf8' }
    );
    const report = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(report.rows.length, 1);
    assert.equal(report.rows[0].nodes, 5);
    assert.equal(report.rows[0].relations, 4);
    assert.equal(report.rebuildSize, 5);
    assert.equal(report.rebuild50k.semanticRootChanged, true);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
