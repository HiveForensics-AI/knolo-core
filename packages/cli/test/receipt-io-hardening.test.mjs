import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as core from '@knolo/core';
import { runReceiptCli } from '../bin/receipt.mjs';

test('receipt verify rejects directory image paths cleanly, fails closed on invalid UTF-8 JSON, and rejects non-object knolo.lock.json', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-io-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // 1. Invalid UTF-8 bytes in receipt bundle JSON must fail closed instead of substituting U+FFFD.
  const badUtf8Bundle = path.join(dir, 'bad-utf8.json');
  writeFileSync(
    badUtf8Bundle,
    Buffer.concat([
      Buffer.from('{"note":"'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('"}'),
    ])
  );
  await assert.rejects(
    () =>
      runReceiptCli(
        ['verify', badUtf8Bundle, '--pack', path.join(dir, 'img.v5')],
        { cwd: dir, core }
      ),
    /Receipt bundle is not valid UTF-8/
  );

  // 2. Passing a directory as --pack must fail with a clear non-file error instead of raw EISDIR.
  const validBundle = path.join(dir, 'bundle.json');
  writeFileSync(
    validBundle,
    JSON.stringify({
      version: 'knolo-receipt-bundle-v1',
      pack: { reference: 'acme/docs@1.0.0' },
      receipt: {},
    })
  );
  await assert.rejects(
    () =>
      runReceiptCli(['verify', validBundle, '--pack', dir], {
        cwd: dir,
        core,
      }),
    /Image must be a regular file/
  );

  // 3. Non-object knolo.lock.json (e.g. JSON array) must fail closed instead of silently returning empty packs.
  writeFileSync(path.join(dir, 'knolo.lock.json'), '[]');
  await assert.rejects(
    () =>
      runReceiptCli(['verify', validBundle, '--pack', 'acme/docs@1.0.0'], {
        cwd: dir,
        core,
      }),
    /knolo\.lock\.json must be a JSON object/
  );

  // 4. Passing a directory as the receipt bundle must fail with a clear regular-file diagnostic.
  await assert.rejects(
    () =>
      runReceiptCli(['verify', dir, '--pack', path.join(dir, 'img.v5')], {
        cwd: dir,
        core,
      }),
    /Receipt bundle must be a regular file/
  );
});
