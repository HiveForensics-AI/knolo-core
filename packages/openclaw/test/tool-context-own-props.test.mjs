import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '../dist/index.js';
import {
  assertToolContextCurrent,
  callerFromToolContext,
} from '../dist/tool_context.js';

test('callerFromToolContext and assertToolContextCurrent reject null, inherited fields, and exotic built-ins', () => {
  assert.equal(callerFromToolContext(null), undefined);

  const inheritedAudience = Object.create({ agentId: 'spoofed', sessionId: 's1' });
  assert.equal(
    callerFromToolContext({ memoryAudience: inheritedAudience }),
    undefined
  );

  const exoticAudience = new Date();
  Object.setPrototypeOf(exoticAudience, Object.prototype);
  exoticAudience.agentId = 'spoofed';
  assert.equal(
    callerFromToolContext({ memoryAudience: exoticAudience }),
    undefined
  );

  assert.deepEqual(
    callerFromToolContext({ memoryAudience: { agentId: 'a1', sessionId: 's1' } }),
    { agentId: 'a1', sessionId: 's1' }
  );

  assert.throws(
    () => assertToolContextCurrent(null),
    (err) => err instanceof KnoloPluginError && err.code === 'ACCESS_DENIED'
  );
  const inheritedCtx = Object.create({ assertInvocationCurrent: () => {} });
  assert.throws(
    () => assertToolContextCurrent(inheritedCtx),
    (err) => err instanceof KnoloPluginError && err.code === 'ACCESS_DENIED'
  );
});
