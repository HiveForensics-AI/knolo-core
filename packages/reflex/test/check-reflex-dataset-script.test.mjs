import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/check-reflex-dataset.mjs'
);

test('check-reflex-dataset rejects directory paths and primitive JSON payloads', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-reflex-ds-'));
  try {
    assert.throws(
      () => execFileSync(process.execPath, [SCRIPT, dir], { stdio: 'pipe' }),
      /not a regular file/
    );
    const badJson = path.join(dir, 'null.json');
    writeFileSync(badJson, 'null\n', 'utf8');
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, badJson], { stdio: 'pipe' }),
      /must be an array or dataset envelope object/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
