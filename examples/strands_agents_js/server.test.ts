import assert from 'node:assert/strict';
import test from 'node:test';
import { knoloClient } from './server.ts';

test('rejects missing and relative configuration paths before starting a server', async () => {
  await assert.rejects(knoloClient(''), /absolute path/);
  await assert.rejects(knoloClient('relative/config.json'), /absolute path/);
});

test('rejects malformed server arguments before starting a server', async () => {
  const previous = process.env.KNOLO_MCP_ARGS;
  const config = `${process.cwd()}/config.json`;
  try {
    process.env.KNOLO_MCP_ARGS = '{';
    await assert.rejects(knoloClient(config), SyntaxError);
    for (const value of ['null', '{}', '[1]', '["ok", false]']) {
      process.env.KNOLO_MCP_ARGS = value;
      await assert.rejects(knoloClient(config), /JSON array of strings/);
    }
  } finally {
    if (previous === undefined) delete process.env.KNOLO_MCP_ARGS;
    else process.env.KNOLO_MCP_ARGS = previous;
  }
});
