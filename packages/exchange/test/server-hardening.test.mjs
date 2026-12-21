import assert from 'node:assert/strict';
import test from 'node:test';
import { constantTimeBearerMatch, parseRange } from '../dist/server.js';

test('constantTimeBearerMatch verifies admin bearer tokens safely', () => {
  assert.equal(
    constantTimeBearerMatch('Bearer secret-123', 'secret-123'),
    true
  );
  assert.equal(
    constantTimeBearerMatch('Bearer secret-124', 'secret-123'),
    false
  );
  assert.equal(constantTimeBearerMatch('Bearer short', 'secret-123'), false);
  assert.equal(constantTimeBearerMatch(undefined, 'secret-123'), false);
  assert.equal(constantTimeBearerMatch('Bearer secret-123', ''), false);
});

test('parseRange rejects unsafe integer offsets and accepts valid byte ranges', () => {
  assert.deepEqual(parseRange('bytes=0-9', 100), { start: 0, end: 9 });
  assert.deepEqual(parseRange('bytes=10-', 100), { start: 10, end: 99 });
  assert.throws(
    () => parseRange('bytes=9007199254740993-', Number.MAX_SAFE_INTEGER),
    /range is malformed/
  );
  assert.throws(
    () => parseRange('bytes=0-9007199254740993', Number.MAX_SAFE_INTEGER),
    /range is malformed/
  );
});
