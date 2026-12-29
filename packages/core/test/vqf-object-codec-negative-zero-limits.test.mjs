import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor } from '../dist/index.js';
import { encodeVqfObjectPayload } from '../dist/compression/vqf1/object_codec.js';

const notAPayload = canonicalCbor({});

for (const name of ['maxObjects', 'maxDigests', 'maxStrings', 'maxBlobs']) {
  test(`VQF object codec rejects a negative zero ${name} limit`, () => {
    assert.throws(
      () => encodeVqfObjectPayload(notAPayload, { limits: { [name]: -0 } }),
      (error) =>
        error instanceof RangeError &&
        error.message === `Invalid VQF object codec ${name} limit.`
    );
  });

  test(`VQF object codec still accepts a real zero ${name} limit`, () => {
    // A real 0 passes limit validation and fails later, on the payload itself.
    assert.throws(
      () => encodeVqfObjectPayload(notAPayload, { limits: { [name]: 0 } }),
      (error) => !error.message.includes(`codec ${name} limit`)
    );
  });
}
