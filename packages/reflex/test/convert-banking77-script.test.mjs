import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/convert-banking77.mjs'
);

test('convert-banking77 rejects directory sources, empty CSVs, and unclosed quotes', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-banking77-'));
  const out = path.join(dir, 'out.json');
  try {
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, dir, out], { stdio: 'pipe' }),
      /not a regular file/
    );
    const emptyCsv = path.join(dir, 'empty.csv');
    writeFileSync(emptyCsv, '', 'utf8');
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, emptyCsv, out], {
          stdio: 'pipe',
        }),
      /contains only 0 rows/
    );
    const brokenCsv = path.join(dir, 'broken.csv');
    writeFileSync(brokenCsv, 'text,category\n"unclosed,cat\n', 'utf8');
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, brokenCsv, out], {
          stdio: 'pipe',
        }),
      /unclosed quoted field/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
