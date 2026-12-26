import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/create-reflex-dataset-review-template.mjs'
);

test('create-reflex-dataset-review-template rejects directory inputs', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-reflex-rev-'));
  const out = path.join(dir, 'review.json');
  try {
    assert.throws(
      () =>
        execFileSync(process.execPath, [SCRIPT, dir, out], { stdio: 'pipe' }),
      /not a regular file/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
