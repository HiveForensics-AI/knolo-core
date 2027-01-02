import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxError } from '../dist/errors.js';
import { launchMcp, mcpBinPath } from '../dist/launch.js';

test('mcpBinPath and launchMcp reject non-string, empty, relative, or NUL-containing paths with BoxError', async () => {
  for (const badStart of [null, '', '   ', '/tmp/a\0b']) {
    assert.throws(
      () => mcpBinPath(badStart),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }

  for (const badConfig of [
    null,
    '',
    '   ',
    'relative/config.json',
    '/tmp/a\0b.json',
  ]) {
    await assert.rejects(
      () => launchMcp(badConfig),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }
});
