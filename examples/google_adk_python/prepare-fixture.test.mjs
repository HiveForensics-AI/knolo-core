import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'prepare-fixture.mjs');

test('prepare-fixture rejects blank destination and writes valid fixture config', () => {
  assert.throws(
    () => execFileSync(process.execPath, [SCRIPT, '   '], { stdio: 'pipe' }),
    /non-empty path/
  );
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-adk-prep-'));
  try {
    const out = execFileSync(process.execPath, [SCRIPT, dir], {
      encoding: 'utf8',
    }).trim();
    assert.equal(existsSync(out), true);
    const cfg = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(cfg.mounts.length, 1);
    assert.equal(cfg.mounts[0].id, 'support-policy');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
