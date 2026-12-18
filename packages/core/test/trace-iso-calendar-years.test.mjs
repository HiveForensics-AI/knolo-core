import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrace } from '../dist/index.js';

test('createTrace().push accepts real ISO timestamps in years 0000-0099 and still rejects impossible dates', () => {
  const trace = createTrace();
  const validTimestamps = [
    '0000-01-01T00:00:00Z',
    '0000-02-29T12:34:56.123456789Z',
    '0050-06-15T12:30:45+08:00',
    '0096-02-29T00:00:00.5-05:00',
    '0099-12-31T23:59:59Z',
  ];
  for (const ts of validTimestamps) {
    trace.push({ type: 'agent.selected', ts, agentId: 'support' });
  }
  assert.equal(trace.events.length, validTimestamps.length);

  for (const badTs of [
    '0001-02-29T00:00:00Z',
    '0050-02-30T00:00:00Z',
    '0099-02-29T00:00:00Z',
    '0000-13-01T00:00:00Z',
  ]) {
    assert.throws(
      () =>
        trace.push({ type: 'agent.selected', ts: badTs, agentId: 'support' }),
      /ts must be a non-empty ISO timestamp string/,
      `expected invalid ts to be rejected: ${badTs}`
    );
  }
  assert.equal(trace.events.length, validTimestamps.length);
});
