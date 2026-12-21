import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor } from '../dist/index.js';
import { encodeVqfQueryIndexPayload } from '../dist/compression/vqf1/query_index_codec.js';

const notAPayload = canonicalCbor({});

for (const name of [
  'maxObjects',
  'maxPostings',
  'maxKeys',
  'maxDigests',
  'maxStrings',
]) {
  test(`VQF query-index codec rejects a negative zero ${name} limit`, () => {
    assert.throws(
      () => encodeVqfQueryIndexPayload(notAPayload, { limits: { [name]: -0 } }),
      (error) =>
        error instanceof RangeError &&
        error.message === `Invalid VQF query-index codec ${name} limit.`
    );
  });

  test(`VQF query-index codec still accepts a real zero ${name} limit`, () => {
    // A real 0 passes limit validation and fails later, on the payload itself.
    assert.throws(
      () => encodeVqfQueryIndexPayload(notAPayload, { limits: { [name]: 0 } }),
      (error) => !error.message.includes(`codec ${name} limit`)
    );
  });
}
