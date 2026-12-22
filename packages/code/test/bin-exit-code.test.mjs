import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const binPath = path.resolve(here, '../bin/knolo-code.mjs');

test('knolo-code bin exits 0 on --help and non-zero on unknown subcommand', () => {
  const help = spawnSync(process.execPath, [binPath, '--help'], {
    encoding: 'utf8',
  });
  assert.equal(help.status, 0, help.stderr || help.stdout);

  const bad = spawnSync(
    process.execPath,
    [binPath, '--definitely-unknown-flag'],
    {
      encoding: 'utf8',
    }
  );
  assert.notEqual(bad.status, 0);
});
