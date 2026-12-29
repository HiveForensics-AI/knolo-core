import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRange } from '../dist/server.js';

test('parseRange clamps a last-byte-pos past the end of the blob', () => {
  // RFC 9110 section 14.1.2: a last-pos at or past the current length is
  // replaced by length - 1, so clients that ask for a fixed-size chunk
  // larger than the blob still get the tail instead of a 416.
  assert.deepEqual(parseRange('bytes=0-999999', 10), { start: 0, end: 9 });
  assert.deepEqual(parseRange('bytes=5-999999', 10), { start: 5, end: 9 });
  assert.deepEqual(parseRange('bytes=9-10', 10), { start: 9, end: 9 });
  // A first-byte-pos at or past the end stays unsatisfiable.
  assert.throws(() => parseRange('bytes=10-999999', 10), /range is malformed/);
  assert.throws(() => parseRange('bytes=10-', 10), /range is malformed/);
  // Reversed and unsafe ranges stay malformed.
  assert.throws(() => parseRange('bytes=5-4', 10), /range is malformed/);
  assert.throws(
    () => parseRange('bytes=0-9007199254740993', 10),
    /range is malformed/
  );
});
