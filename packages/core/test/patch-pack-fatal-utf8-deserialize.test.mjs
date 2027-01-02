import assert from 'node:assert/strict';
import test from 'node:test';
import { deserializePatchPack } from '../dist/patch_pack.js';

test('deserializePatchPack rejects malformed UTF-8 bytes instead of substituting U+FFFD', () => {
  // {"version":1,"baseFingerprint":"<0xff>","ops":[]}
  const bad = Uint8Array.from([
    ...new TextEncoder().encode('{"version":1,"baseFingerprint":"'),
    0xff,
    ...new TextEncoder().encode('","ops":[]}'),
  ]);
  assert.throws(
    () => deserializePatchPack(bad),
    /Invalid patch pack payload\./
  );
});
