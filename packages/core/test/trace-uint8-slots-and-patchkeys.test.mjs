import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createTrace } from '../dist/trace.js';

const TS = '2026-12-22T20:00:00.000Z';

test('createTrace clones cross-realm and stripped Uint8Array via intrinsic slots, rejects detached buffers, and validates patchKeys bounds and revoked Proxies', () => {
  const trace = createTrace();

  // Cross-realm Uint8Array with poisoned Symbol.iterator is cloned cleanly via backing bytes.
  const crossBytes = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  let iterCalled = 0;
  Object.defineProperty(crossBytes, Symbol.iterator, {
    value() {
      iterCalled += 1;
      return [9, 9, 9, 9][Symbol.iterator]();
    },
  });
  trace.push({
    type: 'tool.requested',
    ts: TS,
    agentId: 'agent-1',
    call: {
      type: 'tool_call',
      callId: 'c1',
      tool: 'bin',
      args: { data: crossBytes },
    },
  });
  assert.equal(iterCalled, 0);
  const stored = trace.events[0].call.args.data;
  assert.notEqual(stored, crossBytes);
  assert.deepEqual([...stored], [1, 2, 3, 4]);

  // Prototype-stripped Uint8Array is also cloned cleanly via intrinsic slots.
  const stripped = Object.setPrototypeOf(new Uint8Array([7, 8]), null);
  trace.push({
    type: 'tool.requested',
    ts: TS,
    agentId: 'agent-1',
    call: {
      type: 'tool_call',
      callId: 'c1b',
      tool: 'bin',
      args: { data: stripped },
    },
  });
  assert.deepEqual([...trace.events[1].call.args.data], [7, 8]);

  // Detached Uint8Array inside payload fails closed.
  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () =>
      trace.push({
        type: 'tool.requested',
        ts: TS,
        agentId: 'agent-1',
        call: {
          type: 'tool_call',
          callId: 'c2',
          tool: 'bin',
          args: { data: detached },
        },
      }),
    /detached Uint8Array/i
  );

  // Invalid proxy lengths (-0, -1, NaN, 1.5) and revoked Proxies on patchKeys fail closed.
  const revokedPatchKeys = Proxy.revocable(['a'], {});
  revokedPatchKeys.revoke();
  assert.throws(
    () =>
      trace.push({
        type: 'prompt.resolved',
        ts: TS,
        agentId: 'agent-1',
        patchKeys: revokedPatchKeys.proxy,
      }),
    /patchKeys must be an array/i
  );

  for (const badLen of [-0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () =>
        trace.push({
          type: 'prompt.resolved',
          ts: TS,
          agentId: 'agent-1',
          patchKeys: badProxy,
        }),
      /patchKeys must be an array/i
    );
  }
});
