import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isToolCallV1,
  isToolResultV1,
  parseToolCallV1FromText,
} from '../dist/index.js';

test('isToolResultV1 rejects non-string or blank error.code while accepting valid optional codes', () => {
  assert.equal(
    isToolResultV1({
      type: 'tool_result',
      callId: 'c1',
      tool: 'search',
      ok: false,
      error: { message: 'timeout', code: 'ETIMEDOUT' },
    }),
    true
  );
  assert.equal(
    isToolResultV1({
      type: 'tool_result',
      callId: 'c1',
      tool: 'search',
      ok: false,
      error: { message: 'timeout' },
    }),
    true
  );

  for (const badCode of [123, '', '   ', {}, [], null, true]) {
    assert.equal(
      isToolResultV1({
        type: 'tool_result',
        callId: 'c1',
        tool: 'search',
        ok: false,
        error: { message: 'timeout', code: badCode },
      }),
      false,
      `expected error.code=${JSON.stringify(badCode)} to be rejected`
    );
  }
});

test('isToolCallV1 and isToolResultV1 reject prototype-inherited fields', () => {
  assert.equal(
    isToolCallV1(
      Object.create({
        type: 'tool_call',
        callId: 'c1',
        tool: 'search',
        args: {},
      })
    ),
    false
  );
  assert.equal(
    isToolResultV1(
      Object.create({
        type: 'tool_result',
        callId: 'c1',
        tool: 'search',
        ok: true,
      })
    ),
    false
  );
});

test('parseToolCallV1FromText recovers tool calls after an unclosed opening brace in prose', () => {
  const text =
    'Checking {unclosed context before calling {"type":"tool_call","callId":"call-1","tool":"search","args":{"q":"knolo"}}';
  const parsed = parseToolCallV1FromText(text);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'call-1',
    tool: 'search',
    args: { q: 'knolo' },
  });

  // Balanced outer JSON that merely embeds a nested tool_call value must NOT be extracted.
  const nested = JSON.stringify({
    wrapper: {
      type: 'tool_call',
      callId: 'call-2',
      tool: 'search',
      args: {},
    },
  });
  assert.equal(parseToolCallV1FromText(nested), null);

  // Stray quote before the JSON object still does not hide a valid tool call.
  const strayQuote =
    'Measure 12" pipe then {"type":"tool_call","callId":"call-3","tool":"calc","args":{"mm":300}}';
  assert.equal(parseToolCallV1FromText(strayQuote)?.callId, 'call-3');

  // Many unclosed braces finish cleanly in linear time.
  assert.equal(parseToolCallV1FromText('{'.repeat(20_000)), null);
});
