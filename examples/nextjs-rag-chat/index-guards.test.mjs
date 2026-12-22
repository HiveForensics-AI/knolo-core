import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'index.mjs');

test('nextjs-rag-chat example fails cleanly without deleting existing my-kb-chat when scaffolder is missing', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-nextjs-example-'));
  const existing = path.join(dir, 'my-kb-chat');
  mkdirSync(existing);
  try {
    const res = spawnSync(process.execPath, [SCRIPT], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /Missing create-knolo-app binary/);
    assert.equal(existsSync(existing), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
