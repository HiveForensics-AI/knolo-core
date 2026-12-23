import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const binPath = path.resolve(__dirname, '..', 'bin', 'knolo-box.mjs');

test('knolo-box bin reports unexpected rejections from main() to stderr', () => {
  const preload =
    'data:text/javascript,' +
    encodeURIComponent(
      "import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; os.homedir = () => { throw new Error('homedir unavailable'); }; syncBuiltinESMExports();"
    );
  const result = spawnSync(
    process.execPath,
    ['--import', preload, binPath, 'status'],
    { encoding: 'utf8' }
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /knolo-box: homedir unavailable/);
});
