import assert from 'node:assert/strict';
import test from 'node:test';
import { isToolCallV1, isToolResultV1 } from '../dist/index.js';

test('isToolCallV1 reads each field once and returns false for throwing getters', () => {
  let reads = 0;
  const call = {
    type: 'tool_call',
    tool: 'search',
    args: {},
    get callId() {
      reads += 1;
      return 'c1';
    },
  };
  assert.equal(isToolCallV1(call), true);
  assert.equal(reads, 1);

  const throwing = {
    type: 'tool_call',
    callId: 'c1',
    get tool() {
      throw new Error('boom');
    },
    args: {},
  };
  assert.equal(isToolCallV1(throwing), false);
});

test('isToolResultV1 reads each field once and returns false for throwing getters', () => {
  let errorReads = 0;
  let codeReads = 0;
  const result = {
    type: 'tool_result',
    callId: 'c1',
    tool: 'search',
    ok: false,
    get error() {
      errorReads += 1;
      return {
        message: 'failed',
        get code() {
          codeReads += 1;
          return 'E_FAIL';
        },
      };
    },
  };
  assert.equal(isToolResultV1(result), true);
  assert.equal(errorReads, 1);
  assert.equal(codeReads, 1);

  const throwingResult = {
    type: 'tool_result',
    callId: 'c1',
    tool: 'search',
    ok: true,
    get error() {
      throw new Error('boom');
    },
  };
  assert.equal(isToolResultV1(throwingResult), false);
});
