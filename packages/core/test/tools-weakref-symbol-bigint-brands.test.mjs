import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { isToolCallV1, isToolResultV1 } from '../dist/tools.js';

function makeStrippedExotics(props) {
  return [
    Object.assign(
      Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
      props
    ),
    Object.assign(Object.setPrototypeOf(Object(1n), Object.prototype), props),
    Object.assign(
      Object.setPrototypeOf(new WeakRef({}), Object.prototype),
      props
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new WeakRef({}), Object.prototype)'
      ),
      props
    ),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype),
      props
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
      ),
      props
    ),
  ];
}

test('isToolCallV1 and isToolResultV1 reject prototype-stripped boxed Symbol/BigInt, WeakRef, and FinalizationRegistry', () => {
  const validCall = { type: 'tool_call', callId: 'c1', tool: 'search', args: {} };
  const validErrResult = {
    type: 'tool_result',
    callId: 'c1',
    tool: 'search',
    ok: false,
    error: { message: 'boom' },
  };
  assert.equal(isToolCallV1(validCall), true);
  assert.equal(isToolResultV1(validErrResult), true);

  for (const exotic of makeStrippedExotics(validCall)) {
    assert.equal(isToolCallV1(exotic), false);
  }
  for (const exoticArgs of makeStrippedExotics({ q: 'hello' })) {
    assert.equal(isToolCallV1({ ...validCall, args: exoticArgs }), false);
  }
  for (const exotic of makeStrippedExotics(validErrResult)) {
    assert.equal(isToolResultV1(exotic), false);
  }
  for (const exoticErr of makeStrippedExotics({ message: 'boom' })) {
    assert.equal(
      isToolResultV1({ ...validErrResult, error: exoticErr }),
      false
    );
  }
});
