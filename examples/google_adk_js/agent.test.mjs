import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Stub @google/adk so agent.ts can be unit-tested without installing example deps.
const stubLoader = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@google/adk') {
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export class MCPToolset { constructor(params) { this.params = params; } } export class LlmAgent { constructor(cfg) { this.cfg = cfg; } }') };
  }
  return nextResolve(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(stubLoader)}`);

const agentPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'agent.ts'
);

test('connectionParams normalizes --config= args, rejects repeated/malformed --config, blank command, and relative config', async () => {
  const prevCfg = process.env.KNOLO_MCP_CONFIG;
  const prevArgs = process.env.KNOLO_MCP_ARGS;
  const prevCmd = process.env.KNOLO_MCP_COMMAND;
  delete process.env.KNOLO_MCP_CONFIG;
  try {
    const mod = await import(
      `${new URL(`file:///${agentPath.replace(/\\/g, '/')}`).href}?v=1`
    );
    const absTarget = path.resolve(agentPath);

    // 1. Replaces existing --config=/old without duplicating --config
    process.env.KNOLO_MCP_ARGS = JSON.stringify([
      '-y',
      '@knolo/mcp@0.2.5',
      '--config=/old/knolo.json',
    ]);
    delete process.env.KNOLO_MCP_COMMAND;
    const params = mod.connectionParams(absTarget);
    assert.deepEqual(params.serverParams.args, [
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
    const params2 = mod.connectionParams(absTarget);
    assert.deepEqual(params2.serverParams.args, [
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
      assert.throws(() => mod.connectionParams(absTarget), /--config/);
    }

    // 4. Rejects blank KNOLO_MCP_COMMAND
    delete process.env.KNOLO_MCP_ARGS;
    process.env.KNOLO_MCP_COMMAND = '   ';
    assert.throws(() => mod.connectionParams(absTarget), /KNOLO_MCP_COMMAND/);

    // 5. Rejects relative or blank explicit config path
    delete process.env.KNOLO_MCP_COMMAND;
    assert.throws(
      () => mod.connectionParams('relative/knolo-mcp.json'),
      /absolute path/i
    );
    assert.throws(() => mod.connectionParams('   '), /absolute path/i);
  } finally {
    if (prevCfg === undefined) delete process.env.KNOLO_MCP_CONFIG;
    else process.env.KNOLO_MCP_CONFIG = prevCfg;
    if (prevArgs === undefined) delete process.env.KNOLO_MCP_ARGS;
    else process.env.KNOLO_MCP_ARGS = prevArgs;
    if (prevCmd === undefined) delete process.env.KNOLO_MCP_COMMAND;
    else process.env.KNOLO_MCP_COMMAND = prevCmd;
  }
});
