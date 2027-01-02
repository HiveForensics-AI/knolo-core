import assert from 'node:assert/strict';
import test from 'node:test';
import { exportExchangeDirectory, importExchangeDirectory } from '../dist/filesystem.js';

test('exportExchangeDirectory and importExchangeDirectory reject non-object and blank/NUL path inputs', async () => {
  await assert.rejects(() => exportExchangeDirectory({}, null), /input must be an object/);
  await assert.rejects(() => exportExchangeDirectory({}, { now: 1, imagePath: '   ', outDir: '/tmp', to: 'peer' }), /imagePath/);
  await assert.rejects(() => exportExchangeDirectory({}, { now: 1, imagePath: '/tmp/a\0b', outDir: '/tmp', to: 'peer' }), /imagePath/);
  await assert.rejects(() => importExchangeDirectory({}, null), /input must be an object/);
  await assert.rejects(() => importExchangeDirectory({}, { now: 1, directory: '   ' }), /directory/);
  await assert.rejects(() => importExchangeDirectory({}, { now: 1, directory: '/tmp/a\0b' }), /directory/);
});
