import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack } from '../dist/index.js';
import { CortexError } from '../dist/cortex/errors.js';
import {
  mountCortexImage,
  normalizeCortexQuery,
  retrieveHits,
} from '../dist/cortex/retrieve.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('mountCortexImage uses intrinsic binary slots, accepts cross-realm Uint8Array/ArrayBuffer, and rejects detached/forged buffers', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
  ]);

  // Cross-realm Uint8Array with non-zero byteOffset mounts cleanly.
  const crossRealmView = vm.runInNewContext(
    '(src) => { const ab = new ArrayBuffer(src.length + 4); const u8 = new Uint8Array(ab, 2, src.length); u8.set(src); return u8; }'
  )(pack);
  assert.equal(crossRealmView instanceof Uint8Array, false);
  const mountedCross = mountCortexImage(crossRealmView);
  assert.equal(mountedCross.image.kind, 'v4-pack');

  // Forged Uint8Array prototype without internal slot is rejected.
  const forged = Object.setPrototypeOf({ length: 4 }, Uint8Array.prototype);
  assert.throws(
    () => mountCortexImage(forged),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
  );

  // Detached ArrayBuffer and detached Uint8Array fail closed with CORTEX_IMAGE_INVALID.
  const detachedAb = detachArrayBuffer(new ArrayBuffer(16));
  assert.throws(
    () => mountCortexImage(detachedAb),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
  );
  const backing = new ArrayBuffer(pack.length);
  const detachedView = new Uint8Array(backing);
  detachedView.set(pack);
  detachArrayBuffer(backing);
  assert.throws(
    () => mountCortexImage(detachedView),
    (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
  );
});

test('retrieveHits and normalizeCortexQuery reject exotic policy built-ins, NUL/lone-surrogate queries, and invalid/detached queryEmbedding', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
  ]);
  const mounted = mountCortexImage(pack);

  for (const badQuery of ['hello\u0000world', 'hello\ud800world', 'hello\udc00world']) {
    assert.throws(
      () => normalizeCortexQuery(badQuery),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  strippedError.maxCandidatesPerRound = 5;
  const argsObj = (function () {
    return arguments;
  })();
  argsObj.maxCandidatesPerRound = 5;

  for (const badPolicy of [strippedError, argsObj, new Date(), new Map(), Promise.resolve(1)]) {
    await assert.rejects(
      () => retrieveHits(mounted, badPolicy, 'notice', undefined),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  const embBacking = new ArrayBuffer(16);
  const detachedEmb = new Float32Array(embBacking);
  detachArrayBuffer(embBacking);

  for (const badEmb of [
    detachedEmb,
    new Uint8Array(8),
    new Float32Array([1, Number.NaN]),
    new Float32Array([1, Number.POSITIVE_INFINITY]),
    { [Symbol.toStringTag]: 'Float32Array', length: 2 },
  ]) {
    await assert.rejects(
      () =>
        retrieveHits(
          mounted,
          { maxCandidatesPerRound: 5 },
          'notice',
          undefined,
          badEmb
        ),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }
});
