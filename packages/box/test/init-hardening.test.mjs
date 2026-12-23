import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { BoxError } from '../dist/errors.js';
import { initBox } from '../dist/init.js';

test('initBox rejects oversized existing config files before reading them into memory', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-init-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const configPath = path.join(dir, 'box.json');
  writeFileSync(configPath, Buffer.alloc(1024 * 1024 + 1, 0x20));

  await assert.rejects(
    () =>
      initBox({
        configPath,
        roots: [dir],
        home: dir,
        merge: true,
      }),
    (err) =>
      err instanceof BoxError &&
      err.code === 'BOX_CONFIG' &&
      /exceeds the maximum size limit/.test(err.message)
  );
});
