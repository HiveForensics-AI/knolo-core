import assert from 'node:assert/strict';
import test from 'node:test';
import { parseToolCallV1FromText } from '../dist/index.js';

test('parseToolCallV1FromText refuses nested tool_call inside a valid JSON object even under unclosed or invalid prose braces', () => {
  const unclosedProse =
    'Note {unclosed prose {"wrapper":{"type":"tool_call","callId":"c-leak-1","tool":"search","args":{"q":"secret"}}}';
  assert.equal(parseToolCallV1FromText(unclosedProse), null);

  const closedInvalidProse =
    'Note {invalid prose {"wrapper":{"type":"tool_call","callId":"c-leak-2","tool":"search","args":{"q":"secret"}}} trailing }';
  assert.equal(parseToolCallV1FromText(closedInvalidProse), null);

  // A sibling valid tool_call after a valid non-tool wrapper under invalid prose braces still parses.
  const siblingAfterWrapper =
    'Note {unclosed prose {"wrapper":{"nested":{"type":"tool_call","callId":"c-blocked","tool":"search","args":{}}}} {"type":"tool_call","callId":"c-sibling","tool":"search","args":{"q":"ok"}}';
  const parsed = parseToolCallV1FromText(siblingAfterWrapper);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'c-sibling',
    tool: 'search',
    args: { q: 'ok' },
  });
});

test('parseToolCallV1FromText recovers a tool_call on a later line after an unclosed quote inside prose braces', () => {
  const text = [
    'Context {note: "unclosed quote on prose line',
    '{"type":"tool_call","callId":"c-after-unclosed-quote","tool":"search","args":{"q":"knolo"}}',
  ].join('\n');
  const parsed = parseToolCallV1FromText(text);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'c-after-unclosed-quote',
    tool: 'search',
    args: { q: 'knolo' },
  });
});

test('parseToolCallV1FromText prioritizes a fenced tool_call closed by a longer CommonMark backtick fence even when payload contains triple backticks', () => {
  const text = [
    'Draft {"type":"tool_call","callId":"c-prose","tool":"search","args":{"q":"fallback"}}',
    '```json',
    '{"type":"tool_call","callId":"c-long-close","tool":"search","args":{"q":"use ```ts here"}}',
    '````',
  ].join('\n');
  const parsed = parseToolCallV1FromText(text);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'c-long-close',
    tool: 'search',
    args: { q: 'use ```ts here' },
  });
});

test('parseToolCallV1FromText handles many repeated unclosed TOOL_CALL markers in linear time without quadratic slowdown', () => {
  const repeated = 'TOOL_CALL: { invalid\n'.repeat(4000);
  const start = performance.now();
  const result = parseToolCallV1FromText(repeated);
  const elapsedMs = performance.now() - start;
  assert.equal(result, null);
  assert.ok(
    elapsedMs < 500,
    `expected linear-time marker scan (< 500ms), took ${elapsedMs.toFixed(1)}ms`
  );

  const validAfterRepeated =
    'TOOL_CALL: { "ignored": 1 }\n'.repeat(2000) +
    'TOOL_CALL:\n{\n  "type": "tool_call",\n  "callId": "c-after-many",\n  "tool": "search",\n  "args": { "q": "fast" }\n}';
  const start2 = performance.now();
  const parsed = parseToolCallV1FromText(validAfterRepeated);
  const elapsedMs2 = performance.now() - start2;
  assert.equal(parsed?.callId, 'c-after-many');
  assert.ok(
    elapsedMs2 < 500,
    `expected linear-time marker scan with trailing tool_call (< 500ms), took ${elapsedMs2.toFixed(1)}ms`
  );
});

test('parseToolCallV1FromText rejects non-string inputs including revoked object and function Proxies without throwing', () => {
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  for (const input of [
    null,
    undefined,
    123,
    {},
    [],
    revokedObj.proxy,
    revokedFn.proxy,
  ]) {
    assert.equal(parseToolCallV1FromText(input), null);
  }
});
