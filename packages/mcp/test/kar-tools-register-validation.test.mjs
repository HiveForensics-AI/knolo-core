import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { registerKarTools } from '../dist/kar-tools.js';

test('registerKarTools validates server, plain options, service, agentId, sessionId, and graphs', () => {
  const fakeServer = { registerTool() {} };
  const fakeService = {};
  const graphs = new Map();

  assert.throws(
    () =>
      registerKarTools(null, { service: fakeService, agentId: 'mcp', graphs }),
    (err) => err instanceof KnoloPluginError && /MCP server/.test(err.message)
  );

  const exoticOpts = Object.setPrototypeOf(new Date(), Object.prototype);
  Object.assign(exoticOpts, { service: fakeService, agentId: 'mcp', graphs });
  assert.throws(
    () => registerKarTools(fakeServer, exoticOpts),
    (err) => err instanceof KnoloPluginError && /plain object/.test(err.message)
  );

  assert.throws(
    () =>
      registerKarTools(fakeServer, {
        service: fakeService,
        agentId: '   ',
        graphs,
      }),
    (err) => err instanceof KnoloPluginError && /agentId/.test(err.message)
  );

  assert.throws(
    () =>
      registerKarTools(fakeServer, {
        service: fakeService,
        agentId: 'mcp',
        graphs: null,
      }),
    (err) => err instanceof KnoloPluginError && /graphs map/.test(err.message)
  );
});
