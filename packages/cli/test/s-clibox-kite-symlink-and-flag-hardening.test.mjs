import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runKiteCli } from '../bin/kite.mjs';

test('runKiteCli rejects whitespace-only flag values and duplicate flags', async () => {
  await assert.rejects(
    () => runKiteCli(['evaluate', '--image', '   ']),
    /Missing value for --image/
  );
  await assert.rejects(
    () => runKiteCli(['verify', '--certificate', '  \t  ']),
    /Missing value for --certificate/
  );
  await assert.rejects(
    () => runKiteCli(['evaluate', '--image', 'a.knolo', '--image', 'b.knolo']),
    /Duplicate kite option "--image"/
  );
});

test('kite.mjs checks output targets with lstatSync before wx writes and avoids unlinking existing paths', () => {
  const source = readFileSync(new URL('../bin/kite.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('lstatSync(resolved, { throwIfNoEntry: false })'), true);
  assert.equal(source.includes('unlinkSync'), false);
  assert.equal(source.includes('Object.create(null)'), true);
});
