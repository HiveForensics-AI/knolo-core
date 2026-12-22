import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrace, nowIso } from '../dist/index.js';

test('createTrace().push deep-snapshots decision, call, and result once to block post-push mutation and getter TOCTOU', () => {
  const trace = createTrace();
  const ts = nowIso();

  let decisionReads = 0;
  const nestedDecision = { tag: 'original' };
  const decision = { agentId: 'support', scores: [1, 2], nested: nestedDecision };
  Object.defineProperty(decision, 'reason', {
    enumerable: true,
    get() {
      decisionReads += 1;
      return decisionReads === 1 ? 'matched' : 'tampered';
    },
  });

  trace.push({
    type: 'route.decided',
    ts,
    selectedAgentId: 'support',
    decision,
  });
  decision.agentId = 'hijacked';
  decision.scores.push(99);
  nestedDecision.tag = 'mutated';

  assert.equal(decisionReads, 1);
  assert.equal(trace.events[0].decision.agentId, 'support');
  assert.equal(trace.events[0].decision.reason, 'matched');
  assert.deepEqual(trace.events[0].decision.scores, [1, 2]);
  assert.deepEqual(trace.events[0].decision.nested, { tag: 'original' });

  let callReads = 0;
  const args = { query: 'initial' };
  const call = { type: 'tool_call', callId: 'c1', tool: 'search', args };
  Object.defineProperty(call, 'tool', {
    enumerable: true,
    get() {
      callReads += 1;
      return callReads === 1 ? 'search' : 'exec';
    },
  });

  trace.push({ type: 'tool.requested', ts, agentId: 'support', call });
  args.query = 'rewritten';

  assert.equal(callReads, 1);
  assert.equal(trace.events[1].call.tool, 'search');
  assert.deepEqual(trace.events[1].call.args, { query: 'initial' });

  let okReads = 0;
  const output = { items: ['a'] };
  const result = { type: 'tool_result', callId: 'c1', tool: 'search', output };
  Object.defineProperty(result, 'ok', {
    enumerable: true,
    get() {
      okReads += 1;
      return okReads === 1 ? true : false;
    },
  });

  trace.push({ type: 'tool.executed', ts, agentId: 'support', result, durationMs: 5 });
  output.items.push('tampered');

  assert.equal(okReads, 1);
  assert.equal(trace.events[2].result.ok, true);
  assert.deepEqual(trace.events[2].result.output, { items: ['a'] });
});

test('createTrace().push preserves own __proto__ keys safely and rejects circular, sparse, over-nested, or throwing-proxy payloads', () => {
  const trace = createTrace();
  const ts = nowIso();

  const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"ok":true}');
  trace.push({ type: 'tool.executed', ts, agentId: 'support', result: protoPayload });
  assert.equal(Object.getPrototypeOf(trace.events[0].result), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(trace.events[0].result, '__proto__'), true);
  assert.equal(({}).polluted, undefined);

  const cyclic = { name: 'loop' };
  cyclic.self = cyclic;
  assert.throws(
    () => trace.push({ type: 'tool.requested', ts, agentId: 'support', call: cyclic }),
    /circular/i
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparse = { items: [1, , 3] };
  assert.throws(
    () => trace.push({ type: 'route.decided', ts, selectedAgentId: 'support', decision: sparse }),
    /sparse/i
  );

  let deep = { leaf: 1 };
  for (let i = 0; i < 40; i += 1) deep = { next: deep };
  assert.throws(
    () => trace.push({ type: 'tool.executed', ts, agentId: 'support', result: deep }),
    /nesting depth/i
  );

  const throwingProxy = new Proxy({}, {
    getPrototypeOf() {
      throw new Error('boom');
    },
  });
  assert.throws(() => trace.push(throwingProxy), TypeError);
  assert.equal(trace.events.length, 1);
});
