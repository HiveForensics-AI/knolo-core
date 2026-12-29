import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runReceiptCli } from '../bin/receipt.mjs';

test('runReceiptCli rejects duplicate/whitespace/NUL/unknown flags and guards unprintable thrown values', async () => {
  await assert.rejects(
    () => runReceiptCli(['verify', 'b.json', '--pack', 'a.v5', '--pack', 'b.v5']),
    /Duplicate option --pack/
  );
  await assert.rejects(
    () => runReceiptCli(['verify', 'b.json', '--pack', '   ']),
    /--pack requires a value/
  );
  await assert.rejects(
    () => runReceiptCli(['verify', 'b.json', '--pack', 'a\0b.v5']),
    /--pack requires a value/
  );
  await assert.rejects(() => runReceiptCli(['verify', 'b.json', '-x']), /Unknown option -x/);
  const sparse = ['verify'];
  sparse.length = 2;
  await assert.rejects(
    () => runReceiptCli(sparse),
    /Receipt arguments must be strings/
  );

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-flag-'));
  try {
    const img = path.join(dir, 'a.v5');
    fs.writeFileSync(img, Buffer.from('abc'));
    const bundle = path.join(dir, 'bundle.json');
    fs.writeFileSync(bundle, JSON.stringify({ version: 'knolo-receipt-bundle-v1', pack: {}, receipt: {} }));
    const stubCore = {
      mountKnowledgeImageV5() {
        return {};
      },
      verifyKnoloReceiptBundleV1() {
        throw Object.create(null);
      },
    };
    await assert.rejects(
      () => runReceiptCli(['cite', bundle, '--pack', img], { cwd: dir, core: stubCore }),
      /\[unprintable\] Nothing was written\./
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
