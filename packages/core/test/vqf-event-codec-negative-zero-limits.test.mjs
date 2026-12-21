import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor } from '../dist/index.js';
import { encodeVqfEventPayload } from '../dist/compression/vqf1/event_codec.js';

const notAPayload = canonicalCbor({});

for (const name of ['maxEvents', 'maxParents', 'maxDigests', 'maxStrings']) {
  test(`VQF event codec rejects a negative zero ${name} limit`, () => {
    assert.throws(
      () => encodeVqfEventPayload(notAPayload, { limits: { [name]: -0 } }),
      (error) =>
        error instanceof RangeError &&
        error.message === `Invalid VQF event codec ${name} limit.`
    );
  });

  test(`VQF event codec still accepts a real zero ${name} limit`, () => {
    // A real 0 passes limit validation and fails later, on the payload itself.
    assert.throws(
      () => encodeVqfEventPayload(notAPayload, { limits: { [name]: 0 } }),
      (error) => !error.message.includes(`codec ${name} limit`)
    );
  });
}
