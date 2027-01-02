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
  assert.equal(
    parseToolCallV1FromText(siblingAfterWrapper)?.callId,
    'c-sibling'
  );

  // Stray quote inside unclosed prose followed by a valid wrapper still blocks nested extraction.
  const strayQuoteWrapper =
    'See { 12" pipe ' +
    JSON.stringify({
      wrapper: {
        type: 'tool_call',
        callId: 'c-stray-wrapper',
        tool: 'search',
        args: { q: 'blocked' },
      },
    });
  assert.equal(parseToolCallV1FromText(strayQuoteWrapper), null);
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
  const manyInvalidBraces = '{ "a" } '.repeat(5_000);
  assert.equal(parseToolCallV1FromText(manyInvalidBraces), null);
  assert.ok(
    Date.now() - started < 5_000,
    'expected unclosed fenced block and invalid-brace scans to complete in linear time'
  );

  // Non-string / hostile inputs fail closed cleanly with null.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const bad of [null, undefined, 123, Symbol('x'), revoked, {}]) {
    assert.equal(parseToolCallV1FromText(bad), null);
  }
});
