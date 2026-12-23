import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';

test('CortexError rejects blank, NUL-corrupted, and lone-surrogate messages and paths', () => {
  for (const badMessage of ['', '   ', '\t\n', 'bad\u0000msg', 'bad\ud800msg', 'bad\udc00msg']) {
    assert.throws(
      () => new CortexError('CORTEX_TRACE_INVALID', badMessage),
      TypeError
    );
  }

  for (const badPath of ['bad\u0000path', 'a.\ud800.b', 'a.\udc00.b']) {
    assert.throws(
      () => new CortexError('CORTEX_TRACE_INVALID', 'valid message', badPath),
      TypeError
    );
  }

  // Valid non-empty UTF-16 message (including surrogate pair emoji) and empty/normal path still succeed
  const ok = new CortexError('CORTEX_TRACE_INVALID', 'Trace failed \ud83d\ude80', 'rounds[0]');
  assert.equal(ok.code, 'CORTEX_TRACE_INVALID');
  assert.equal(ok.path, 'rounds[0]');
  const emptyPathOk = new CortexError('CORTEX_TRACE_INVALID', 'Trace failed', '');
  assert.equal(emptyPathOk.path, '');
});
