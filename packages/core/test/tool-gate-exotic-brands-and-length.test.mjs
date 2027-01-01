import assert from 'node:assert/strict';
import test from 'node:test';

import { assertToolCallAllowed } from '../dist/index.js';

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

const VALID_CALL = {
  type: 'tool_call',
  callId: 'c1',
  tool: 'search',
  args: {},
};

const VALID_AGENT = {
  id: 'agent-1',
  toolPolicy: { mode: 'allow', tools: ['search'] },
};

test('assertToolCallAllowed rejects prototype-stripped exotic built-ins for agent, toolPolicy, and call', () => {
  const exoticAgent = attachProps(new Map(), VALID_AGENT);
  assert.throws(
    () => assertToolCallAllowed(exoticAgent, VALID_CALL),
    /agent must be a valid AgentDefinitionV1/
  );

  const exoticPolicy = attachProps(new Date(), {
    mode: 'allow',
    tools: ['search'],
  });
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'agent-1', toolPolicy: exoticPolicy },
        VALID_CALL
      ),
    /toolPolicy must be a plain object/
  );

  const exoticCall = attachProps(
    new Error('boom'),
    VALID_CALL,
    Object.prototype
  );
  Object.defineProperty(exoticCall, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () => assertToolCallAllowed(VALID_AGENT, exoticCall),
    /tool call must be a valid ToolCallV1/
  );
});

test('assertToolCallAllowed rejects mid-loop tools array length mutation', () => {
  const tools = ['search', 'read'];
  Object.defineProperty(tools, 0, {
    enumerable: true,
    configurable: true,
    get() {
      tools.length = 1;
      return 'search';
    },
  });

  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'agent-1', toolPolicy: { mode: 'allow', tools } },
        VALID_CALL
      ),
    /length changed during validation/
  );
});

test('assertToolCallAllowed still accepts valid null-prototype agent and call', () => {
  const agent = Object.assign(Object.create(null), {
    id: 'agent-1',
    toolPolicy: Object.assign(Object.create(null), {
      mode: 'allow',
      tools: ['search'],
    }),
  });
  const call = Object.assign(Object.create(null), VALID_CALL);
  assert.doesNotThrow(() => assertToolCallAllowed(agent, call));
});
