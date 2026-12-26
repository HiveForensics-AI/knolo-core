import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/check-reflex-benchmark.mjs'
);

test('check-reflex-benchmark rejects directory paths and missing required sections', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-reflex-bench-'));
  try {
    assert.throws(
      () => execFileSync(process.execPath, [SCRIPT, dir], { stdio: 'pipe' }),
      /not a regular file/
    );
    const badReport = path.join(dir, 'bad.json');
    writeFileSync(
      badReport,
      JSON.stringify({ schema: 'knolo.reflex.benchmark/v2' }),
      'utf8'
    );
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, badReport], { stdio: 'pipe' }),
      /missing required benchmark, pack, or mrs sections/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
