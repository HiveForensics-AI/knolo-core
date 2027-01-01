import assert from 'node:assert/strict';
import test from 'node:test';
import { parseToolCallV1FromText } from '../dist/index.js';

test('parseToolCallV1FromText preserves inner tool calls inside invalid prose braces when a stray closing brace appears later', () => {
  const text =
    'See {unclosed note {"type":"tool_call","callId":"c-stray","tool":"search","args":{"q":"valve"}} and later }';
  const parsed = parseToolCallV1FromText(text);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'c-stray',
    tool: 'search',
    args: { q: 'valve' },
  });

  // Still refuses to extract a tool_call embedded inside a valid outer JSON object.
  const validOuter = JSON.stringify({
    wrapper: {
      type: 'tool_call',
      callId: 'c-nested',
      tool: 'search',
      args: { q: 'blocked' },
    },
  });
  assert.equal(parseToolCallV1FromText(validOuter), null);
});

test('parseToolCallV1FromText parses multi-line TOOL_CALL markers and fenced JSON containing triple backticks', () => {
  const multiline = [
    'Before {unclosed prose',
    'TOOL_CALL:',
    '{',
    '  "type": "tool_call",',
    '  "callId": "c-multi",',
    '  "tool": "search",',
    '  "args": { "q": "multi line" }',
    '}',
  ].join('\n');
  assert.equal(parseToolCallV1FromText(multiline)?.callId, 'c-multi');

  const fencedWithTicks = [
    '```json',
    '{"type":"tool_call","callId":"c-ticks","tool":"search","args":{"q":"how to write ```ts blocks"}}',
    '```',
  ].join('\n');
  const parsed = parseToolCallV1FromText(fencedWithTicks);
  assert.equal(parsed?.callId, 'c-ticks');
  assert.equal(parsed?.args?.q, 'how to write ```ts blocks');
});
