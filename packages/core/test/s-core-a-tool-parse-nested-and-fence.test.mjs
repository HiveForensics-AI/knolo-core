import assert from 'node:assert/strict';
import test from 'node:test';
import { parseToolCallV1FromText } from '../dist/index.js';

test('parseToolCallV1FromText refuses nested tool calls inside valid JSON wrappers even after an unclosed brace', () => {
  const unclosedPrefix =
    'Note: {unclosed prose ' +
    JSON.stringify({
      wrapper: {
        type: 'tool_call',
        callId: 'c-nested-blocked',
        tool: 'search',
        args: { q: 'secret' },
      },
    });
  assert.equal(parseToolCallV1FromText(unclosedPrefix), null);

  const invalidOuterWithClosingBrace =
    'Note: {unclosed prose ' +
    JSON.stringify({
      wrapper: {
        type: 'tool_call',
        callId: 'c-nested-blocked-2',
        tool: 'search',
        args: { q: 'secret' },
      },
    }) +
    ' trailing }';
  assert.equal(parseToolCallV1FromText(invalidOuterWithClosingBrace), null);

  // A sibling top-level tool call AFTER the valid wrapper inside unclosed prose still recovers.
  const siblingAfterWrapper =
    'Note: {unclosed ' +
    JSON.stringify({
      wrapper: {
        type: 'tool_call',
        callId: 'c-skip',
        tool: 'search',
        args: { q: 'skip' },
      },
    }) +
    ' then ' +
    JSON.stringify({
      type: 'tool_call',
      callId: 'c-sibling',
      tool: 'search',
      args: { q: 'keep' },
    });
  assert.equal(parseToolCallV1FromText(siblingAfterWrapper)?.callId, 'c-sibling');
});

test('parseToolCallV1FromText ignores inline backtick fallback inside already-parsed fenced blocks and handles many unclosed fences linearly', () => {
  const nestedInFence = [
    '```json',
    '{"wrapper":"```json {\\"type\\":\\"tool_call\\",\\"callId\\":\\"c-fake\\",\\"tool\\":\\"search\\",\\"args\\":{\\"q\\":\\"x\\"}} ```"}',
    '```',
  ].join('\n');
  assert.equal(parseToolCallV1FromText(nestedInFence), null);

  const embeddedFencedExample = [
    '````json',
    '{"example":"```json\\n{\\"type\\":\\"tool_call\\",\\"callId\\":\\"c-doc\\",\\"tool\\":\\"search\\",\\"args\\":{\\"q\\":\\"doc\\"}}\\n```"}',
    '````',
  ].join('\n');
  assert.equal(parseToolCallV1FromText(embeddedFencedExample), null);

  const started = Date.now();
  const manyUnclosed = '```json\n'.repeat(10_000);
  assert.equal(parseToolCallV1FromText(manyUnclosed), null);
  assert.ok(
    Date.now() - started < 5_000,
    'expected unclosed fenced block scan to complete in linear time'
  );
});
