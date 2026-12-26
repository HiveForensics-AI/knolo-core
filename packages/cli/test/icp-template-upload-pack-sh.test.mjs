import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../templates/icp-knowledge-canister/scripts/upload-pack.sh'
);

test('CLI ICP template upload-pack.sh rejects empty packs before invoking knolo', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /Non-empty pack file not found/);
  if (process.platform !== 'win32') {
    const dir = mkdtempSync(path.join(tmpdir(), 'knolo-tpl-up-'));
    const empty = path.join(dir, 'empty.knolo');
    writeFileSync(empty, Buffer.alloc(0));
    try {
      const res = spawnSync('bash', [SCRIPT], {
        env: { ...process.env, PACK_PATH: empty, KNOLO_BIN: '/nonexistent/knolo' },
        encoding: 'utf8',
      });
      assert.notEqual(res.status, 0);
      assert.match(res.stderr, /Non-empty pack file not found/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
