import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const exampleDir = path.join(repoRoot, 'examples/anythingllm');
const toolNames = ['knolo_search', 'knolo_get', 'knolo_verify', 'knolo_status'];

function jsonLines(text) {
  return text
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line));
}

function waitFor(read, ready, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const found = read().find(ready);
      if (found) {
        clearInterval(timer);
        resolve(found);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timed out waiting for the server'));
      }
    }, 25);
  });
}

test('the AnythingLLM example uses an absolute stdio config', async () => {
  const pkg = JSON.parse(
    await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const example = JSON.parse(
    await readFile(
      path.join(exampleDir, 'anythingllm_mcp_servers.json'),
      'utf8'
    )
  );
  const server = example.mcpServers.knolo;
  assert.equal(server.command, 'npx');
  assert.deepEqual(server.args, [
    '-y',
    `@knolo/mcp@${pkg.version}`,
    '--config',
    '/absolute/knolo-mcp.json',
  ]);
  assert.equal(path.isAbsolute(server.args[3]), true);
  const encoded = JSON.stringify(example);
  assert.equal(encoded.includes('http'), false);
  assert.equal(encoded.includes('url'), false);
  assert.equal(encoded.includes('port'), false);
  const readme = await readFile(
    path.join(repoRoot, 'packages/mcp/README.md'),
    'utf8'
  );
  assert.match(readme, /anythingllm_mcp_servers\.json/);
  assert.match(readme, /in-container absolute paths/);
  const note = await readFile(path.join(exampleDir, 'README.md'), 'utf8');
  assert.match(note, /\/app\/server\/storage/);
  assert.match(note, /examples\/glama/);
});

test('the AnythingLLM smoke lists the four read-only tools', async () => {
  const child = spawn(process.execPath, [path.join(exampleDir, 'smoke.mjs')], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const send = (message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'anythingllm-smoke', version: '0.0.0' },
      },
    });
    const initialized = await waitFor(
      () => jsonLines(stdout),
      (message) => message.id === 1,
      90000
    );
    assert.equal(initialized.result.serverInfo.name, 'knolo');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = await waitFor(
      () => jsonLines(stdout),
      (message) => message.id === 2,
      20000
    );
    const names = listed.result.tools.map((tool) => tool.name);
    for (const name of toolNames) {
      assert.equal(names.includes(name), true, name);
    }
  } catch (error) {
    process.stderr.write(stderr);
    throw error;
  } finally {
    child.stdin.end();
    child.kill();
  }
});
