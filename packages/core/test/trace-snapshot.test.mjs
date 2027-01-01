import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrace, nowIso } from '../dist/index.js';

test('createTrace().push snapshots validated event fields and patchKeys to block TOCTOU getters and post-push mutation', () => {
  const trace = createTrace();
  const ts = nowIso();

  let statusReads = 0;
  const getterEvent = { type: 'run.completed', ts, agentId: 'a1' };
  Object.defineProperty(getterEvent, 'status', {
    enumerable: true,
    get() {
      statusReads += 1;
      return statusReads === 1 ? 'ok' : 'forged';
    },
  });
  trace.push(getterEvent);
  assert.equal(statusReads, 1);
  assert.equal(trace.events[0].status, 'ok');

  const patchKeys = ['k1'];
  const mutable = {
    type: 'prompt.resolved',
    ts,
    agentId: 'a1',
    patchKeys,
  };
  trace.push(mutable);
  mutable.agentId = 'mutated';
  patchKeys.push(123);
  assert.equal(trace.events[1].agentId, 'a1');
  assert.deepEqual(trace.events[1].patchKeys, ['k1']);
});
