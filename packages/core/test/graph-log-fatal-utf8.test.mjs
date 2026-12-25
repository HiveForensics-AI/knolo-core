import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createGraphLog,
  serializeClaimGraphLog,
  deserializeClaimGraphLog,
} from '../dist/index.js';

test('graph log decoding rejects invalid UTF-8 and decodes valid bytes', () => {
  const log = createGraphLog();
  assert.deepEqual(deserializeClaimGraphLog(serializeClaimGraphLog(log)), log);

  const bad = Uint8Array.from([
    ...new TextEncoder().encode('{"version":1,"ops":[],"x":"'),
    0xff,
    ...new TextEncoder().encode('"}'),
  ]);
  assert.throws(() => deserializeClaimGraphLog(bad));
});
