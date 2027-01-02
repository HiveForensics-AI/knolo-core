import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'upload-pack.sh');

test('upload-pack.sh rejects blank PACK_LABEL and empty pack files before invoking dfx', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-upload-pack-'));
  const emptyFile = path.join(dir, 'empty.knolo');
  const tinyFile = path.join(dir, 'tiny.knolo');
  writeFileSync(emptyFile, Buffer.alloc(0));
  writeFileSync(tinyFile, Buffer.from('ok'));
  try {
    const emptyRes = spawnSync('bash', [SCRIPT], {
      env: { ...process.env, PACK_PATH: emptyFile, DFX_BIN: '/nonexistent/dfx' },
      encoding: 'utf8',
    });
    assert.notEqual(emptyRes.status, 0);
    assert.match(emptyRes.stderr, /non-empty regular file/);

    const labelRes = spawnSync('bash', [SCRIPT], {
      env: {
        ...process.env,
        PACK_PATH: tinyFile,
        PACK_LABEL: '   ',
        DFX_BIN: '/nonexistent/dfx',
      },
      encoding: 'utf8',
    });
    assert.notEqual(labelRes.status, 0);
    assert.match(labelRes.stderr, /PACK_LABEL must be a non-empty string/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
