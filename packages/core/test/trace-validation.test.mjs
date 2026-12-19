import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrace, nowIso } from '../dist/index.js';

test('createTrace().push rejects null, non-plain objects, unknown event types, and blank timestamps without mutating events', () => {
  const trace = createTrace();

  for (const invalid of [
    null,
    undefined,
    'event',
    [],
    Object.create({ type: 'agent.selected', ts: nowIso(), agentId: 'a' }),
  ]) {
    assert.throws(() => trace.push(invalid), TypeError);
  }
  assert.throws(() => trace.push({ type: 'unknown.event', ts: nowIso() }), /Unknown or missing trace event type/i);
  assert.throws(() => trace.push({ type: 'agent.selected', ts: '' }), /ts must be a non-empty/i);
  assert.throws(() => trace.push({ type: 'agent.selected', ts: '   ' }), /ts must be a non-empty/i);
  assert.throws(() => trace.push({ type: 'agent.selected', ts: 12345 }), /ts must be a non-empty/i);
  assert.equal(trace.events.length, 0);

  const valid = { type: 'agent.selected', ts: nowIso(), agentId: 'support' };
  trace.push(valid);
  assert.deepEqual(trace.events, [valid]);
});
