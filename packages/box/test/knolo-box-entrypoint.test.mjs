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

test('knolo-box bin safely reports revoked Proxy and throwing Error.message rejections', () => {
  const revokedPreload =
    'data:text/javascript,' +
    encodeURIComponent(
      "import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; os.homedir = () => { const r = Proxy.revocable({}, {}); r.revoke(); throw r.proxy; }; syncBuiltinESMExports();"
    );
  const revokedRes = spawnSync(
    process.execPath,
    ['--import', revokedPreload, binPath, 'status'],
    { encoding: 'utf8' }
  );
  assert.equal(revokedRes.status, 1);
  assert.match(revokedRes.stderr, /knolo-box: unknown error/);

  const throwingMsgPreload =
    'data:text/javascript,' +
    encodeURIComponent(
      "import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; os.homedir = () => { const err = new Error('hidden'); Object.defineProperty(err, 'message', { get() { throw new Error('getter boom'); } }); throw err; }; syncBuiltinESMExports();"
    );
  const throwingRes = spawnSync(
    process.execPath,
    ['--import', throwingMsgPreload, binPath, 'status'],
    { encoding: 'utf8' }
  );
  assert.equal(throwingRes.status, 1);
  assert.match(throwingRes.stderr, /knolo-box: unknown error/);
});
