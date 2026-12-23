import test from 'node:test';
import assert from 'node:assert/strict';

test('fatal UTF-8 decoder rejects malformed byte sequences (#1350)', () => {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  assert.equal(decoder.decode(new TextEncoder().encode('ok')), 'ok');
  assert.throws(() => decoder.decode(new Uint8Array([0xff, 0xfe])), TypeError);
});
