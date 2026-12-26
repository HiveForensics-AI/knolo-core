import assert from 'node:assert/strict';
import test from 'node:test';
import { parseToolCallV1FromText } from '../dist/index.js';

test('parseToolCallV1FromText does not leak a nested tool_call from a valid JSON object inside invalid outer braces', () => {
  const closedInvalidOuter =
    'Note {prose ' +
    JSON.stringify({
      wrapper: {
        type: 'tool_call',
        callId: 'c-nested-closed',
        tool: 'search',
        args: { q: 'blocked' },
      },
    }) +
    ' end}';
  assert.equal(parseToolCallV1FromText(closedInvalidOuter), null);

  const unclosedInvalidOuter =
    'Note {unclosed ' +
    JSON.stringify({
      outer: {
        inner: {
          type: 'tool_call',
          callId: 'c-nested-unclosed',
          tool: 'search',
          args: { q: 'blocked' },
        },
      },
    });
  assert.equal(parseToolCallV1FromText(unclosedInvalidOuter), null);
});

test('parseToolCallV1FromText skips nested tool_calls inside valid wrapper JSON but recovers a sibling tool_call in invalid outer braces', () => {
  const wrapper = JSON.stringify({
    wrapper: {
      type: 'tool_call',
      callId: 'c-nested-skip',
      tool: 'search',
      args: { q: 'blocked' },
    },
  });
  const sibling = JSON.stringify({
    type: 'tool_call',
    callId: 'c-sibling-real',
    tool: 'search',
    args: { q: 'allowed' },
  });

  const closedText = `Log {context ${wrapper} then ${sibling} done}`;
  assert.deepEqual(parseToolCallV1FromText(closedText), {
    type: 'tool_call',
    callId: 'c-sibling-real',
    tool: 'search',
    args: { q: 'allowed' },
  });

  const unclosedText = `Log {unclosed ${wrapper} then ${sibling}`;
  assert.deepEqual(parseToolCallV1FromText(unclosedText), {
    type: 'tool_call',
    callId: 'c-sibling-real',
    tool: 'search',
    args: { q: 'allowed' },
  });
});

test('parseToolCallV1FromText still recovers a tool_call inside nested invalid prose braces', () => {
  const nestedInvalidProse =
    'Outer {prose {more prose ' +
    JSON.stringify({
      type: 'tool_call',
      callId: 'c-deep-prose',
      tool: 'calc',
      args: { x: 42 },
    }) +
    '} }';
  assert.deepEqual(parseToolCallV1FromText(nestedInvalidProse), {
    type: 'tool_call',
    callId: 'c-deep-prose',
    tool: 'calc',
    args: { x: 42 },
  });
});
