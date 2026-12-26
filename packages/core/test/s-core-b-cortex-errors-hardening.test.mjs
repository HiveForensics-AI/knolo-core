import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';

test('CortexError rejects lone UTF-16 surrogates in messages and paths while preserving valid astral Unicode', () => {
  for (const badMessage of [
    'bad\ud800msg',
    'bad\udc00msg',
    '\ud800',
    '\udfff',
    'unpaired-end\ud83d',
  ]) {
    assert.throws(
      () => new CortexError('CORTEX_TRACE_INVALID', badMessage),
      TypeError
    );
  }

  for (const badPath of ['a.\ud800.b', 'a.\udc00.b', 'end\ud83d']) {
    assert.throws(
      () => new CortexError('CORTEX_TRACE_INVALID', 'valid message', badPath),
      TypeError
    );
  }

  const ok = new CortexError(
    'CORTEX_TRACE_INVALID',
    'Trace failed \ud83d\ude80',
    'rounds[0]'
  );
  assert.equal(ok.code, 'CORTEX_TRACE_INVALID');
  assert.equal(ok.path, 'rounds[0]');

  const astralPathOk = new CortexError(
    'CORTEX_TRACE_INVALID',
    'Trace failed',
    'rounds.\ud83d\ude80'
  );
  assert.equal(astralPathOk.path, 'rounds.\ud83d\ude80');

  const emptyPathOk = new CortexError(
    'CORTEX_TRACE_INVALID',
    'Trace failed',
    ''
  );
  assert.equal(emptyPathOk.path, '');
});
