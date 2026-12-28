import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runKiteCli } from '../bin/kite.mjs';

test('kite evaluate and verify name the missing image, contract, rules, or certificate file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kite-input-'));
  const missing = (name) => path.join(dir, name);

  // Every input is missing: the image is reported first.
  await assert.rejects(
    () =>
      runKiteCli([
        'evaluate',
        '--image',
        missing('image.v5'),
        '--contract',
        missing('contract.json'),
        '--rules',
        missing('rules.json'),
      ]),
    (error) =>
      error.message === `KITE_INPUT_MISSING: ${missing('image.v5')} is missing.`
  );

  // A readable stand-in image keeps the image read happy; the contract is next.
  const standInImage = path.join(dir, 'image.v5');
  writeFileSync(standInImage, 'not-a-real-image-but-a-regular-file');
  await assert.rejects(
    () =>
      runKiteCli([
        'evaluate',
        '--image',
        standInImage,
        '--contract',
        missing('contract.json'),
        '--rules',
        missing('rules.json'),
      ]),
    (error) =>
      error.message ===
      `KITE_INPUT_MISSING: ${missing('contract.json')} is missing.`
  );

  // Contract present: the rules file is named next.
  const contract = path.join(dir, 'contract.json');
  writeFileSync(contract, '{"kind":"kite-contract-1"}');
  await assert.rejects(
    () =>
      runKiteCli([
        'evaluate',
        '--image',
        standInImage,
        '--contract',
        contract,
        '--rules',
        missing('rules.json'),
      ]),
    (error) =>
      error.message === `KITE_INPUT_MISSING: ${missing('rules.json')} is missing.`
  );

  // verify reads the certificate before the image, so its absence is named.
  await assert.rejects(
    () =>
      runKiteCli([
        'verify',
        '--image',
        missing('image.v5'),
        '--contract',
        missing('contract.json'),
        '--rules',
        missing('rules.json'),
        '--certificate',
        missing('certificate.json'),
      ]),
    (error) =>
      error.message ===
      `KITE_INPUT_MISSING: ${missing('certificate.json')} is missing.`
  );
});
