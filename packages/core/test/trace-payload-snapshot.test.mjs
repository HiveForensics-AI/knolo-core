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
  for (let i = 0; i < 1100; i += 1) deep = { next: deep };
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

test('createTrace().push keeps a tool result with a long comment thread or syntax tree', () => {
  const trace = createTrace();
  const push = (output) =>
    trace.push({
      type: 'tool.executed',
      ts: nowIso(),
      agentId: 'support',
      result: {
        type: 'tool_result',
        callId: 'c1',
        tool: 'read',
        ok: true,
        output,
      },
    });

  // Every reply adds two levels, the comment and its list of replies.
  let thread = { author: 'ada', text: 'Fixed in 2.1.', replies: [] };
  for (let i = 0; i < 40; i += 1) {
    thread = { author: `user-${i}`, text: 'Any news?', replies: [thread] };
  }
  push(thread);
  assert.deepEqual(trace.events[0].result.output, thread);

  // The syntax tree of `a0 + a1 + ... + a300` is as deep as the sum is long.
  let sum = { type: 'Identifier', name: 'a0' };
  for (let i = 1; i <= 300; i += 1) {
    const right = { type: 'Identifier', name: `a${i}` };
    sum = { type: 'BinaryExpression', operator: '+', left: sum, right };
  }
  push(sum);
  assert.deepEqual(trace.events[1].result.output, sum);

  // The trace has its own copy at every level.
  sum.left.left.right.name = 'changed';
  assert.equal(trace.events[1].result.output.left.left.right.name, 'a298');

  // A shared part is copied once, or this result would need 2^40 copies.
  let shared = { name: 'root commit' };
  for (let i = 0; i < 40; i += 1) shared = { parents: [shared, shared] };
  push(shared);
  const { parents } = trace.events[2].result.output;
  assert.notEqual(parents[0], shared.parents[0]);
  assert.equal(parents[0], parents[1]);

  // The depth limit still counts every level below a shared part.
  const chain = (end) => {
    for (let i = 0; i < 600; i += 1) end = { next: end };
    return end;
  };
  const tail = chain('end');
  assert.throws(() => push([tail, chain(tail)]), /nesting depth/i);
});
