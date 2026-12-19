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

test('parseToolCallV1FromText does not let an unclosed TOOL_CALL marker poison a subsequent multiline TOOL_CALL over prior prose', () => {
  const text = [
    'Draft {"type":"tool_call","callId":"c-prose-fallback","tool":"search","args":{"q":"wrong"}}',
    'TOOL_CALL: { invalid',
    'TOOL_CALL:',
    '{',
    '  "type": "tool_call",',
    '  "callId": "c-multiline-winner",',
    '  "tool": "search",',
    '  "args": { "q": "right" }',
    '}',
  ].join('\n');
  const parsed = parseToolCallV1FromText(text);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'c-multiline-winner',
    tool: 'search',
    args: { q: 'right' },
  });
});

test('parseToolCallV1FromText recovers a second TOOL_CALL marker on the same line after an unclosed quote, even when payload contains TOOL_CALL:', () => {
  const text =
    'TOOL_CALL: { broken " TOOL_CALL: {"type":"tool_call","callId":"c-same-line","tool":"search","args":{"q":"recovered"}}';
  const parsed = parseToolCallV1FromText(text);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'c-same-line',
    tool: 'search',
    args: { q: 'recovered' },
  });

  const compoundWithNestedMarker =
    'TOOL_CALL: { broken " TOOL_CALL: {"type":"tool_call","callId":"c1","tool":"search","args":{"q":"TOOL_CALL: x"}}';
  const parsedCompound = parseToolCallV1FromText(compoundWithNestedMarker);
  assert.deepEqual(parsedCompound, {
    type: 'tool_call',
    callId: 'c1',
    tool: 'search',
    args: { q: 'TOOL_CALL: x' },
  });
});

test('parseToolCallV1FromText advances past a non-tool JSON object after a multiline TOOL_CALL marker', () => {
  const text = [
    'Draft {"type":"tool_call","callId":"c-prose","tool":"search","args":{"q":"wrong"}}',
    'TOOL_CALL:',
    '{"meta": 1}',
    '{',
    '  "type": "tool_call",',
    '  "callId": "c-after-meta",',
    '  "tool": "search",',
    '  "args": { "q": "ok" }',
    '}',
  ].join('\n');
  const parsed = parseToolCallV1FromText(text);
  assert.deepEqual(parsed, {
    type: 'tool_call',
    callId: 'c-after-meta',
    tool: 'search',
    args: { q: 'ok' },
  });
});

test('parseToolCallV1FromText handles many repeated unclosed markers and unclosed fences in linear time', () => {
  const repeatedMarkers = 'TOOL_CALL: { invalid\n'.repeat(4000);
  assert.equal(parseToolCallV1FromText(repeatedMarkers), null);

  const repeatedSameLineBroken = 'TOOL_CALL: { broken " '.repeat(2000);
  assert.equal(parseToolCallV1FromText(repeatedSameLineBroken), null);

  const repeatedUnclosedFences = '```json\n'.repeat(4000);
  assert.equal(parseToolCallV1FromText(repeatedUnclosedFences), null);

  // Descending unclosed fences (`×1002 down to `×3) must remain strictly O(L).
  const descendingUnclosedLines = [];
  for (let len = 1002; len >= 3; len -= 1) {
    descendingUnclosedLines.push('`'.repeat(len) + 'json');
  }
  assert.equal(
    parseToolCallV1FromText(descendingUnclosedLines.join('\n')),
    null
  );

  // Descending unclosed fences followed by a valid closed block still parse cleanly.
  const descendingThenValid = [
    ...descendingUnclosedLines.slice(0, 200),
    '```json',
    '{"type":"tool_call","callId":"c-after-desc","tool":"search","args":{"q":"ok"}}',
    '```',
  ].join('\n');
  assert.deepEqual(parseToolCallV1FromText(descendingThenValid), {
    type: 'tool_call',
    callId: 'c-after-desc',
    tool: 'search',
    args: { q: 'ok' },
  });

  const validAfterRepeated =
    'TOOL_CALL: { "ignored": 1 }\n'.repeat(2000) +
    'TOOL_CALL:\n{\n  "type": "tool_call",\n  "callId": "c-after-many",\n  "tool": "search",\n  "args": { "q": "fast" }\n}';
  const parsed = parseToolCallV1FromText(validAfterRepeated);
  assert.equal(parsed?.callId, 'c-after-many');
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
