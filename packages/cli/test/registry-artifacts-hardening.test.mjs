import assert from 'node:assert/strict';
import os from 'node:os';
import test from 'node:test';
import { downloadBlobToTemp } from '../bin/registry/artifacts.mjs';

test('downloadBlobToTemp rejects non-string/NUL url, exotic options, bad tempDir, and -0 expectedSize', async () => {
  const tmp = os.tmpdir();
  await assert.rejects(() => downloadBlobToTemp(null, { tempDir: tmp }), /HTTPS URL string/);
  await assert.rejects(() => downloadBlobToTemp('https://example.test/a\0b', { tempDir: tmp }), /HTTPS URL string/);

  const exoticOpts = Object.setPrototypeOf(new Date(), Object.prototype);
  exoticOpts.tempDir = tmp;
  await assert.rejects(() => downloadBlobToTemp('https://example.test/pack', exoticOpts), /plain object/);
  await assert.rejects(() => downloadBlobToTemp('https://example.test/pack', null), /plain object/);

  await assert.rejects(() => downloadBlobToTemp('https://example.test/pack', { tempDir: '' }), /tempDir/);
  await assert.rejects(() => downloadBlobToTemp('https://example.test/pack', { tempDir: 'a\0b' }), /tempDir/);
  await assert.rejects(
    () => downloadBlobToTemp('https://example.test/pack', { tempDir: tmp, expectedSize: -0 }),
    /sizeBytes is invalid/
  );
});
