import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const binPath = fileURLToPath(new URL('../bin/reflex.mjs', import.meta.url));

test('reflex CLI rejects directories and invalid UTF-8 JSON inputs fail-closed', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-reflex-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const subdir = path.join(dir, 'img-dir');
  mkdirSync(subdir);
  assert.throws(
    () =>
      execFileSync(process.execPath, [binPath, 'inspect', subdir], {
        stdio: 'pipe',
      }),
    (err) => /must be a regular file/.test(String(err.stderr))
  );

  const badUtf8 = path.join(dir, 'bad.json');
  writeFileSync(badUtf8, Buffer.from([0x7b, 0xff, 0x7d]));
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [binPath, 'build', badUtf8, path.join(dir, 'out.knolo')],
        { stdio: 'pipe' }
      ),
    (err) => /not valid UTF-8/.test(String(err.stderr))
  );
});
