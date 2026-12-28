import assert from 'node:assert/strict';
import test from 'node:test';
import { runKiteCli } from '../bin/kite.mjs';

test('kite calls a stray positional an argument, not an option', async () => {
  await assert.rejects(
    () => runKiteCli(['evaluate', 'stray-positional']),
    (error) =>
      error.message.startsWith(
        'Unexpected kite argument "stray-positional".'
      ) === true
  );
  await assert.rejects(
    () => runKiteCli(['verify', 'stray-positional']),
    (error) =>
      error.message.startsWith(
        'Unexpected kite argument "stray-positional".'
      ) === true
  );
  // Unknown -- options keep their message.
  await assert.rejects(
    () => runKiteCli(['evaluate', '--bogus']),
    /Unknown kite option "--bogus"/
  );
});
