import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertToolContextCurrent,
  callerFromToolContext,
  executeWithCurrentToolContext,
} from '../dist/tool_context.js';
import { KnoloPluginError } from '../dist/index.js';

test('callerFromToolContext returns undefined on nullish/non-object contexts and ignores inherited fields', () => {
  assert.equal(callerFromToolContext(null), undefined);
  assert.equal(callerFromToolContext(undefined), undefined);
  assert.equal(callerFromToolContext([]), undefined);

  const inheritedCtx = Object.create({
    memoryAudience: { agentId: 'spoofed', sessionId: 'sess-1' },
  });
  assert.equal(callerFromToolContext(inheritedCtx), undefined);

  const inheritedAudience = {
    memoryAudience: Object.create({ agentId: 'spoofed', sessionId: 'sess-1' }),
  };
  assert.equal(callerFromToolContext(inheritedAudience), undefined);

  const inheritedSession = {
    memoryAudience: Object.assign(Object.create({ sessionId: 'spoofed' }), {
      agentId: 'agent-1',
    }),
  };
  assert.deepEqual(callerFromToolContext(inheritedSession), {
    agentId: 'agent-1',
  });

  assert.deepEqual(
    callerFromToolContext({
      memoryAudience: { agentId: 'agent-1', sessionId: 'sess-1' },
    }),
    { agentId: 'agent-1', sessionId: 'sess-1' }
  );
});

test('assertToolContextCurrent fails closed with ACCESS_DENIED on invalid or inherited authority hooks', async () => {
  for (const bad of [null, undefined, 'bad', []]) {
    assert.throws(
      () => assertToolContextCurrent(bad),
      (err) => err instanceof KnoloPluginError && err.code === 'ACCESS_DENIED'
    );
  }

  const inheritedHook = Object.create({
    assertInvocationCurrent() {},
  });
  assert.throws(
    () => assertToolContextCurrent(inheritedHook),
    (err) => err instanceof KnoloPluginError && err.code === 'ACCESS_DENIED'
  );

  assert.throws(
    () =>
      assertToolContextCurrent({
        assertInvocationCurrent() {},
        assertMemoryAudienceCurrent: null,
      }),
    (err) => err instanceof KnoloPluginError && err.code === 'ACCESS_DENIED'
  );

  let checks = 0;
  const result = await executeWithCurrentToolContext(
    {
      assertInvocationCurrent() {
        checks += 1;
      },
      assertMemoryAudienceCurrent() {
        checks += 10;
      },
    },
    async () => 'ok'
  );
  assert.equal(result, 'ok');
  assert.equal(checks, 22);
});
