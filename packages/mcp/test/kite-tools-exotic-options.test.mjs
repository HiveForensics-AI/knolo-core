import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { registerKiteTools } from '../dist/kite-tools.js';

test('registerKiteTools rejects reparented exotic built-ins for options', () => {
  const fakeServer = { registerTool() {} };
  const fakeService = { evaluateKite() {}, verifyKite() {} };
  const exoticOpts = Object.setPrototypeOf(new Date(), Object.prototype);
  Object.assign(exoticOpts, {
    service: fakeService,
    agentId: 'mcp',
    prepare: async () => {},
  });

  assert.throws(
    () => registerKiteTools(fakeServer, exoticOpts),
    (err) =>
      err instanceof KnoloPluginError &&
      /options must be an object/.test(err.message)
  );
});
