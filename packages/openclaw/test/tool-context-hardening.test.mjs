import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertToolContextCurrent,
  callerFromToolContext,
  executeWithCurrentToolContext,
} from '../dist/tool_context.js';

test('callerFromToolContext rejects null, inherited prototype fields, blank agentId, and exotic audiences', () => {
  assert.equal(callerFromToolContext(null), undefined);
  assert.equal(callerFromToolContext(undefined), undefined);
  assert.equal(callerFromToolContext([]), undefined);

  const inheritedCtx = Object.create({
    memoryAudience: { agentId: 'spoofed', sessionId: 's1' },
  });
  assert.equal(callerFromToolContext(inheritedCtx), undefined);

  const inheritedAudience = Object.create({ agentId: 'spoofed' });
  assert.equal(
    callerFromToolContext({ memoryAudience: inheritedAudience }),
    undefined
  );

  assert.equal(
    callerFromToolContext({ memoryAudience: { agentId: '   ' } }),
    undefined
  );

  const mapAudience = new Map();
  mapAudience.agentId = 'agent-map';
  assert.equal(callerFromToolContext({ memoryAudience: mapAudience }), undefined);

  assert.deepEqual(
    callerFromToolContext({
      memoryAudience: { agentId: 'agent-1', sessionId: 'sess-1' },
    }),
    { agentId: 'agent-1', sessionId: 'sess-1' }
  );
});

test('assertToolContextCurrent and executeWithCurrentToolContext fail closed on inherited or malformed hooks', async () => {
  assert.throws(() => assertToolContextCurrent(null), /ACCESS_DENIED|authority/);

  const inheritedHook = Object.create({ assertInvocationCurrent: () => {} });
  assert.throws(() => assertToolContextCurrent(inheritedHook), /authority/);

  assert.throws(
    () =>
      assertToolContextCurrent({
        assertInvocationCurrent: () => {},
        assertMemoryAudienceCurrent: 'not-a-function',
      }),
    /audience authority/
  );

  await assert.rejects(
    () =>
      executeWithCurrentToolContext(
        { assertInvocationCurrent: () => {} },
        'not-a-function'
      ),
    /operation must be a function/
  );
});
