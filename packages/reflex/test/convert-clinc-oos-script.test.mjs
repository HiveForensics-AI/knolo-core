import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/convert-clinc-oos.mjs'
);

test('convert-clinc-oos rejects directory sources and non-object JSON payloads', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-clinc-'));
  const out = path.join(dir, 'out.json');
  try {
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, dir, out], { stdio: 'pipe' }),
      /not a regular file/
    );
    const badJson = path.join(dir, 'bad.json');
    writeFileSync(badJson, '[]\n', 'utf8');
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, badJson, out], {
          stdio: 'pipe',
        }),
      /must be an object/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
