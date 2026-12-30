import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnoloMcpServer } from '../dist/index.js';

test('createKnoloMcpServer rejects null, exotic options, and invalid or -0 maxHits', () => {
  assert.throws(() => createKnoloMcpServer(null), TypeError);
  const exotic = Object.setPrototypeOf(new Date(), Object.prototype);
  exotic.maxHits = 5;
  assert.throws(() => createKnoloMcpServer(exotic), TypeError);

  for (const badHits of [-0, 0, -1, 1.5, Number.NaN]) {
    assert.throws(
      () =>
        createKnoloMcpServer({
          service: {},
          agentId: 'mcp',
          maxHits: badHits,
          graphs: new Map(),
        }),
      RangeError
    );
  }
});
