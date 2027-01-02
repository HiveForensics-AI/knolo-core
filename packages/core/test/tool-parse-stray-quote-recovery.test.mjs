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

const call = (callId) => ({
  type: 'tool_call',
  callId,
  tool: 'search',
  args: { q: 'knolo' },
});

test('parseToolCallV1FromText reads an answer with code in it without a delay', () => {
  // Every line is a brace group that is not JSON and has quotes. The time to
  // read them doubled with each line and was several seconds for 20 lines.
  const rows = (count) =>
    Array.from(
      { length: count },
      (_, i) => `  { name: "item ${i}", n: ${i} },`
    );
  const started = performance.now();
  assert.equal(parseToolCallV1FromText(rows(20).join('\n')), null);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 2_000, `took ${Math.round(elapsed)} ms`);

  const longAnswer = [
    ...rows(2_000),
    '{ 12" pipe }',
    JSON.stringify(call('c')),
  ];
  assert.deepEqual(parseToolCallV1FromText(longAnswer.join('\n')), call('c'));
});

test('parseToolCallV1FromText does not return a call that a JSON object wraps after prose braces', () => {
  const log = JSON.stringify({ history: call('c-old') });
  assert.equal(parseToolCallV1FromText(`The log is ${log}`), null);
  assert.equal(
    parseToolCallV1FromText(`Fill in {name}. The log is ${log}`),
    null
  );
  assert.equal(parseToolCallV1FromText(`a { color: red }\n${log}`), null);
  assert.deepEqual(
    parseToolCallV1FromText(
      `Fill in {name}. The log is ${log}. ${JSON.stringify(call('c-new'))}`
    ),
    call('c-new')
  );
});

test('parseToolCallV1FromText recovers a call after a stray quote in a nested prose brace', () => {
  const text = `Use { size "L" { 12" pipe } ${JSON.stringify(call('c-inner'))}`;
  assert.deepEqual(parseToolCallV1FromText(text), call('c-inner'));
});
