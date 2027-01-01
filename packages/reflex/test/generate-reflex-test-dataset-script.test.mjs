import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/generate-reflex-test-dataset.mjs'
);

test('generate-reflex-test-dataset rejects empty output path and generates 500 synthetic tasks', () => {
  assert.throws(
    () => execFileSync(process.execPath, [SCRIPT, ''], { stdio: 'pipe' }),
    /non-empty path/
  );
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-gen-reflex-'));
  const out = path.join(dir, 'tasks.json');
  try {
    execFileSync(process.execPath, [SCRIPT, out], { stdio: 'pipe' });
    const parsed = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(parsed.kind, 'synthetic-test');
    assert.equal(parsed.tasks.length, 500);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
