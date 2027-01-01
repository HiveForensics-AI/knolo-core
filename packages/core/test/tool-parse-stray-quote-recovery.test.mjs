import assert from 'node:assert/strict';
import test from 'node:test';
import { parseToolCallV1FromText } from '../dist/index.js';

test('parseToolCallV1FromText recovers tool calls after an unclosed quote inside prose braces', () => {
  const unclosed =
    'See { 12" pipe {"type":"tool_call","callId":"c-q1","tool":"search","args":{"q":"knolo"}}';
  assert.deepEqual(parseToolCallV1FromText(unclosed), {
    type: 'tool_call',
    callId: 'c-q1',
    tool: 'search',
    args: { q: 'knolo' },
  });

  const closedByProse =
    'See { 12" pipe } {"type":"tool_call","callId":"c-q2","tool":"search","args":{"q":"valve"}}';
  assert.deepEqual(parseToolCallV1FromText(closedByProse), {
    type: 'tool_call',
    callId: 'c-q2',
    tool: 'search',
    args: { q: 'valve' },
  });

  const nested = JSON.stringify({
    note: '12" pipe',
    wrapper: {
      type: 'tool_call',
      callId: 'c-nested',
      tool: 'search',
      args: { q: 'blocked' },
    },
  });
  assert.equal(parseToolCallV1FromText(nested), null);
});
