import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrace, nowIso } from '../dist/index.js';

test('createTrace().push handles null-prototype type safely and rejects invalid or impossible ISO timestamps', () => {
  const trace = createTrace();

  assert.throws(
    () => trace.push({ type: Object.create(null), ts: nowIso() }),
    /Unknown or missing trace event type/
  );

  for (const badTs of [
    'not-a-timestamp',
    '2026-02-30T00:00:00.000Z',
    '2026-13-01T00:00:00.000Z',
    '2026-01-01T25:00:00.000Z',
    ' 2026-01-01T00:00:00.000Z ',
    '2026-01-01',
  ]) {
    assert.throws(
      () => trace.push({ type: 'agent.selected', ts: badTs, agentId: 'support' }),
      /ts must be a non-empty ISO timestamp string/,
      `expected invalid ts to be rejected: ${badTs}`
    );
  }
  assert.equal(trace.events.length, 0);
});

test('createTrace().push validates per-event required and optional payload fields', () => {
  const trace = createTrace();
  const ts = nowIso();
  const sparseKeys = new Array(2);
  sparseKeys[0] = 'k1';

  const invalidEvents = [
    { type: 'agent.selected', ts },
    { type: 'agent.selected', ts, agentId: '   ' },
    { type: 'agent.selected', ts, agentId: 'a', namespace: 123 },
    { type: 'route.requested', ts, text: 123, agentCount: 1 },
    { type: 'route.requested', ts, text: 'hi', agentCount: -1 },
    { type: 'route.requested', ts, text: 'hi', agentCount: -0 },
    { type: 'route.requested', ts, text: 'hi', agentCount: 1.5 },
    { type: 'route.decided', ts, selectedAgentId: 'a', decision: null },
    { type: 'prompt.resolved', ts, agentId: 'a', patchKeys: [123] },
    { type: 'prompt.resolved', ts, agentId: 'a', patchKeys: sparseKeys },
    { type: 'tool.requested', ts, agentId: 'a', call: null },
    { type: 'tool.executed', ts, agentId: 'a', result: null },
    { type: 'tool.executed', ts, agentId: 'a', result: {}, durationMs: -5 },
    { type: 'tool.executed', ts, agentId: 'a', result: {}, durationMs: -0 },
    { type: 'tool.executed', ts, agentId: 'a', result: {}, durationMs: Number.NaN },
    { type: 'run.completed', ts, agentId: 'a', status: 'bogus' },
  ];

  for (const event of invalidEvents) {
    assert.throws(
      () => trace.push(event),
      Error,
      `expected rejection for ${JSON.stringify(event)}`
    );
  }
  assert.equal(trace.events.length, 0);

  // Valid events for every event variant pass cleanly.
  const validEvents = [
    { type: 'route.requested', ts, text: 'hello', agentCount: 2 },
    { type: 'route.decided', ts, selectedAgentId: 'support', decision: { agentId: 'support' } },
    { type: 'agent.selected', ts: '2026-12-17T03:00:00+08:00', agentId: 'support', namespace: 'ops' },
    { type: 'prompt.resolved', ts, agentId: 'support', promptHash: 'abc', patchKeys: ['tone'] },
    { type: 'tool.requested', ts, agentId: 'support', call: { name: 'search' } },
    { type: 'tool.executed', ts, agentId: 'support', result: { ok: true }, durationMs: 0 },
    { type: 'run.completed', ts, agentId: 'support', status: 'ok' },
  ];
  for (const event of validEvents) {
    trace.push(event);
  }
  assert.equal(trace.events.length, validEvents.length);
});
