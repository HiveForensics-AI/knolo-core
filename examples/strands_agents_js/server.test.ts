import assert from 'node:assert/strict';
import test from 'node:test';
import { knoloClient } from './server.ts';

test('rejects explicit invalid config paths', () => {
  for (const config of ['', 'relative/config.json']) {
    assert.throws(() => knoloClient(config), /absolute/);
  }
});

test('rejects malformed arguments before connecting', () => {
  const previous = process.env.KNOLO_MCP_ARGS;
  try {
    process.env.KNOLO_MCP_ARGS = '{';
    assert.throws(() => knoloClient(process.cwd() + '/config.json'), SyntaxError);
    for (const raw of ['null', '{}', '[1]', '["ok", false]']) {
      process.env.KNOLO_MCP_ARGS = raw;
      assert.throws(() => knoloClient(process.cwd() + '/config.json'), /JSON array of strings/);
    }
  } finally {
    if (previous === undefined) delete process.env.KNOLO_MCP_ARGS;
    else process.env.KNOLO_MCP_ARGS = previous;
  }
});
