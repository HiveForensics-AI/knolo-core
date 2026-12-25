import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { validateAgentRegistry } from '../dist/index.js';

function makeValidAgent(overrides = {}) {
  return {
    id: 'assistant',
    version: 1,
    systemPrompt: ['Be concise.'],
    retrievalDefaults: { namespace: ['default'] },
    ...overrides,
  };
}

test('validateAgentRegistry rejects prototype-stripped and cross-realm exotic built-ins via intrinsic slot probes', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  assert.equal(strippedDate instanceof Date, false);
  assert.throws(
    () =>
      validateAgentRegistry({
        version: 1,
        agents: [makeValidAgent({ metadata: strippedDate })],
      }),
    /metadata/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  assert.equal(crossRealmMap instanceof Map, false);
  assert.throws(
    () =>
      validateAgentRegistry({
        version: 1,
        agents: [makeValidAgent({ metadata: crossRealmMap })],
      }),
    /metadata/i
  );

  const strippedRegExp = /abc/;
  Object.setPrototypeOf(strippedRegExp, Object.prototype);
  strippedRegExp.version = 1;
  strippedRegExp.agents = [];
  assert.throws(() => validateAgentRegistry(strippedRegExp), /agent registry/i);

  const strippedPromise = Promise.resolve();
  Object.setPrototypeOf(strippedPromise, null);
  assert.throws(
    () =>
      validateAgentRegistry({
        version: 1,
        agents: [makeValidAgent({ metadata: strippedPromise })],
      }),
    /metadata/i
  );
});
