import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const stubLoader = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@openai/agents') {
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export class MCPServerStdio { constructor(opts) { this.opts = opts; } }') };
  }
  return nextResolve(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(stubLoader)}`);

const serverPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'server.ts'
);

test('knoloServer normalizes --config args, rejects repeated/malformed --config, blank command, and relative config', async () => {
  const prevCfg = process.env.KNOLO_MCP_CONFIG;
  const prevArgs = process.env.KNOLO_MCP_ARGS;
  const prevCmd = process.env.KNOLO_MCP_COMMAND;
  delete process.env.KNOLO_MCP_CONFIG;
  try {
    const mod = await import(
      `${new URL(`file:///${serverPath.replace(/\\/g, '/')}`).href}?v=1`
    );
    const absTarget = path.resolve(serverPath);

    // 1. Replaces existing --config=/old without duplicating --config
    process.env.KNOLO_MCP_ARGS = JSON.stringify([
      '-y',
      '@knolo/mcp@0.2.5',
      '--config=/old/knolo.json',
    ]);
    delete process.env.KNOLO_MCP_COMMAND;
    const srv1 = mod.knoloServer(absTarget);
    assert.deepEqual(srv1.opts.args, [
      '-y',
      '@knolo/mcp@0.2.5',
      '--config',
      absTarget,
    ]);

    // 2. Replaces existing --config /old
    process.env.KNOLO_MCP_ARGS = JSON.stringify([
      '-y',
      '@knolo/mcp@0.2.5',
      '--config',
      '/old/knolo.json',
    ]);
    const srv2 = mod.knoloServer(absTarget);
    assert.deepEqual(srv2.opts.args, [
      '-y',
      '@knolo/mcp@0.2.5',
      '--config',
      absTarget,
    ]);

    // 3. Rejects repeated or malformed --config flags
    for (const bad of [
      ['--config', '/a.json', '--config', '/b.json'],
      ['--config=/a.json', '--config=/b.json'],
      ['--config', '--other'],
      ['--config='],
      ['--config'],
    ]) {
      process.env.KNOLO_MCP_ARGS = JSON.stringify(bad);
      assert.throws(() => mod.knoloServer(absTarget), /--config/);
    }

    // 4. Rejects blank KNOLO_MCP_COMMAND
    delete process.env.KNOLO_MCP_ARGS;
    process.env.KNOLO_MCP_COMMAND = '   ';
    assert.throws(() => mod.knoloServer(absTarget), /KNOLO_MCP_COMMAND/);

    // 5. Rejects relative or blank explicit config path
    delete process.env.KNOLO_MCP_COMMAND;
    assert.throws(
      () => mod.knoloServer('relative/knolo-mcp.json'),
      /absolute path/i
    );
    assert.throws(() => mod.knoloServer('   '), /absolute path/i);
  } finally {
    if (prevCfg === undefined) delete process.env.KNOLO_MCP_CONFIG;
    else process.env.KNOLO_MCP_CONFIG = prevCfg;
    if (prevArgs === undefined) delete process.env.KNOLO_MCP_ARGS;
    else process.env.KNOLO_MCP_ARGS = prevArgs;
    if (prevCmd === undefined) delete process.env.KNOLO_MCP_COMMAND;
    else process.env.KNOLO_MCP_COMMAND = prevCmd;
  }
});
