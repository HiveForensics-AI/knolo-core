import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runComposeCli } from '../bin/compose.mjs';

test('runComposeCli rejects whitespace-only flag values and malformed base64 public keys', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-b64-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  await assert.rejects(
    () =>
      runComposeCli('compose', [
        'create',
        '--members',
        '   ',
        '--out',
        path.join(dir, 'out'),
      ]),
    /Missing value for --members/
  );
  await assert.rejects(
    () => runComposeCli('attest', ['verify', 'a.json', '--public-key', '   ']),
    /Missing value for --public-key/
  );

  const attPath = path.join(dir, 'att.json');
  const badKeyPath = path.join(dir, 'bad-key.json');
  writeFileSync(
    attPath,
    JSON.stringify({ format: 'composition-attestation-1' })
  );
  writeFileSync(
    badKeyPath,
    JSON.stringify({ publicKey: 'not!valid!base64***' })
  );

  await assert.rejects(
    () =>
      runComposeCli('attest', ['verify', attPath, '--public-key', badKeyPath]),
    /Expected valid base64/
  );
});
