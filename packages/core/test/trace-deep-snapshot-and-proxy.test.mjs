import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrace, nowIso } from '../dist/index.js';

test('createTrace().push deep-snapshots decision, call, and result payloads and guards revoked proxies', () => {
  const trace = createTrace();
  const ts = nowIso();

  const decision = {
    type: 'route_decision',
    selected: 'support',
    candidates: [{ agentId: 'support', score: 0.9 }],
    entities: { tier: 'pro' },
  };
  const call = {
    type: 'tool_call',
    callId: 'c1',
    tool: 'lookup',
    args: { nested: { key: 'original' }, tags: ['safe'] },
  };
  const result = {
    type: 'tool_result',
    callId: 'c1',
    tool: 'lookup',
    ok: true,
    output: { rows: ['r1'] },
  };

  trace.push({
    type: 'route.decided',
    ts,
    selectedAgentId: 'support',
    decision,
  });
  trace.push({ type: 'tool.requested', ts, agentId: 'support', call });
  trace.push({ type: 'tool.executed', ts, agentId: 'support', result });

  // Mutating caller objects after push must not alter recorded trace history.
  decision.selected = 'forged';
  decision.candidates[0].agentId = 'forged';
  decision.entities.tier = 'admin';
  call.args.nested.key = 'tampered';
  call.args.tags.push('injected');
  result.ok = false;
  result.output.rows[0] = 'forged';

  assert.equal(trace.events[0].decision.selected, 'support');
  assert.equal(trace.events[0].decision.candidates[0].agentId, 'support');
  assert.equal(trace.events[0].decision.entities.tier, 'pro');
  assert.equal(trace.events[1].call.args.nested.key, 'original');
  assert.deepEqual(trace.events[1].call.args.tags, ['safe']);
  assert.equal(trace.events[2].result.ok, true);
  assert.deepEqual(trace.events[2].result.output.rows, ['r1']);

  // Revoked Proxy and circular nested payloads fail closed deterministically.
  const { proxy, revoke } = Proxy.revocable(
    { type: 'agent.selected', ts, agentId: 'a' },
    {}
  );
  revoke();
  assert.throws(() => trace.push(proxy), /Trace event must be a plain object/);

  const cyclic = { name: 'loop' };
  cyclic.self = cyclic;
  assert.throws(
    () =>
      trace.push({ type: 'tool.requested', ts, agentId: 'a', call: cyclic }),
    /circular/
  );
  assert.equal(trace.events.length, 3);
});

test('createTrace rejects prototype-stripped Error and built-ins including spoofed Symbol.toStringTag = Object', () => {
  const trace = createTrace();
  const ts = '2026-06-01T12:00:00.000Z';

  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    {
      [Symbol.toStringTag]: 'Object',
      type: 'agent.selected',
      ts,
      agentId: 'a',
    }
  );
  assert.throws(() => trace.push(strippedErr), /plain object/);

  const strippedPlainErr = Object.assign(
    Object.setPrototypeOf(new Error('plain'), null),
    {
      type: 'agent.selected',
      ts,
      agentId: 'a',
    }
  );
  assert.throws(() => trace.push(strippedPlainErr), /plain object/);

  const nestedErr = Object.assign(
    Object.setPrototypeOf(new Error('nested'), null),
    {
      [Symbol.toStringTag]: 'Object',
      key: 'val',
    }
  );
  assert.throws(
    () =>
      trace.push({
        type: 'tool.requested',
        ts,
        agentId: 'a',
        call: { name: 'search', args: nestedErr },
      }),
    /plain objects/
  );

  // Enumerable getters on plain trace payloads must be read only once (no structuredClone probe).
  let getterReads = 0;
  const singleReadPayload = {
    get label() {
      getterReads += 1;
      return 'ok';
    },
  };
  trace.push({
    type: 'tool.requested',
    ts,
    agentId: 'a',
    call: { name: 'search', args: singleReadPayload },
  });
  assert.equal(getterReads, 1);
  assert.equal(trace.events[0].call.args.label, 'ok');
});
