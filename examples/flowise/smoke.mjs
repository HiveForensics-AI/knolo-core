import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const graph = JSON.parse(
  await readFile(new URL('./chatflow.json', import.meta.url), 'utf8')
);
const node = (name) => graph.nodes.find((n) => n.data.name === name).data;
const mcp = node('customMCP').inputs;
const expected = ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'];
test('chatflow connects the configured tools, memory and model to the agent', async () => {
  const agent = node('toolAgent');
  for (const [name, port] of [
    ['customMCP', 'tools'],
    ['bufferMemory', 'memory'],
    ['chatOllama', 'model'],
  ]) {
    const source = node(name);
    const ref = '{{' + source.id + '.data.instance}}';
    assert.deepEqual(agent.inputs[port], port === 'tools' ? [ref] : ref);
    const edge = graph.edges.find(
      (e) => e.source === source.id && e.target === agent.id
    );
    assert.equal(edge.sourceHandle, source.outputAnchors[0].id);
    assert.equal(
      edge.targetHandle,
      agent.inputAnchors.find((a) => a.name === port).id
    );
  }
  assert.deepEqual(mcp.mcpActions, expected);
  const config = JSON.parse(mcp.mcpServerConfig);
  assert.deepEqual(
    config,
    JSON.parse(
      await readFile(new URL('./mcp-server.json', import.meta.url), 'utf8')
    )
  );
  assert.equal(config.command, 'node');
  assert.deepEqual(config.args, [
    '/opt/knolo/node_modules/@knolo/mcp/bin/knolo-mcp.mjs',
    '--config',
    '/absolute/knolo-mcp.json',
  ]);
});
for (const scenario of [
  'search',
  'wrong pin',
  'ACCESS_DENIED',
  'AUDIT_UNAVAILABLE',
]) {
  test('Flowise MCP: ' + scenario, { timeout: 30000 }, async () => {
    const config = JSON.parse(mcp.mcpServerConfig);
    const dir = await mkdtemp(path.join(tmpdir(), 'knolo-flowise-'));
    let child;
    let lines;
    try {
      const configPath = execFileSync(
        process.execPath,
        [
          path.join(root, 'examples/google_adk_python/prepare-fixture.mjs'),
          dir,
        ],
        { encoding: 'utf8' }
      ).trim();
      config.args[0] =
        process.env.KNOLO_FLOWISE_BIN ||
        path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
      config.args[2] = configPath;
      const fixture = JSON.parse(await readFile(configPath, 'utf8'));
      const mount = fixture.mounts[0];
      if (scenario === 'wrong pin') mount.sha256 = '0'.repeat(64);
      if (scenario === 'ACCESS_DENIED') mount.principal = 'mcp:other';
      if (scenario === 'AUDIT_UNAVAILABLE')
        fixture.auditDir = path.join(mount.path, 'audit');
      await writeFile(configPath, JSON.stringify(fixture));
      if (scenario === 'search' && process.env.FLOWISE_MCP_CORE) {
        const { validateMCPServerConfig, MCPToolkit } = createRequire(
          import.meta.url
        )(process.env.FLOWISE_MCP_CORE);
        validateMCPServerConfig(config);
        const toolkit = new MCPToolkit(config, 'stdio');
        await toolkit.initialize();
        assert.deepEqual(toolkit.tools.map((t) => t.name).sort(), expected);
        const result = await toolkit.tools
          .find((t) => t.name === 'knolo_search')
          .invoke({ query: 'enterprise refunds' });
        assert.match(result, /Annual enterprise refunds/);
        assert.ok(result.includes(mount.stateRoot));
        assert.match(result, /qr_/);
      }
      child = spawn(process.execPath, config.args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 20000,
      });
      let stderr = '';
      child.stderr.setEncoding('utf8').on('data', (chunk) => {
        stderr += chunk;
      });
      if (scenario === 'wrong pin') {
        const [code] = await once(child, 'close');
        assert.equal(code, 1);
        assert.match(stderr, /pin|hash|sha256|integrity/i);
        return;
      }
      lines = createInterface({ input: child.stdout });
      const iterator = lines[Symbol.asyncIterator]();
      const send = (message) =>
        child.stdin.write(`${JSON.stringify(message)}\n`);
      let id = 0;
      async function rpc(method, params = {}) {
        const requestId = ++id;
        send({ jsonrpc: '2.0', id: requestId, method, params });
        for (;;) {
          const { value: line, done } = await iterator.next();
          if (done) throw new Error(`MCP closed: ${stderr}`);
          const message = JSON.parse(line);
          if (message.id !== requestId) continue;
          assert.equal(message.error, undefined, JSON.stringify(message.error));
          return message.result;
        }
      }
      const initialized = await rpc('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'flowise-smoke', version: '1.0.0' },
      });
      assert.equal(initialized.serverInfo.name, 'knolo');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      const listed = await rpc('tools/list');
      assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), expected);
      const searched = await rpc('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      });
      if (scenario !== 'search') {
        assert.equal(searched.isError, true);
        assert.ok(searched.content[0].text.startsWith(scenario + ':'));
        assert.equal(searched.structuredContent, undefined);
        assert.doesNotMatch(
          JSON.stringify(searched),
          /Annual enterprise refunds/
        );
        assert.deepEqual(await readdir(path.join(dir, 'audit')), []);
        return;
      }
      assert.notEqual(searched.isError, true);
      const body = searched.structuredContent;
      assert.equal(body.hits.length, 1);
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.ok(body.hits[0].objectId);
      assert.equal(body.hits[0].stateRoot, mount.stateRoot);
      assert.match(
        JSON.stringify(searched.content),
        /Annual enterprise refunds/
      );
      const receiptId = body.receipts[0].receiptId;
      assert.match(receiptId, /^qr_/);
      const receipt = await readFile(
        path.join(dir, 'audit', `${receiptId}.json`),
        'utf8'
      );
      const audit = JSON.parse(receipt);
      assert.equal(audit.version, 'openclaw-knolo-query-v1');
      assert.equal(audit.caller.agentId, 'mcp');
      assert.equal(audit.receiptId, receiptId);
      assert.equal(audit.query, 'enterprise refunds');
      assert.equal(audit.byteSha256, mount.sha256);
      assert.equal(audit.stateRoot, mount.stateRoot);
      assert.equal(audit.hitCount, body.hits.length);
    } finally {
      lines?.close();
      if (child && child.exitCode === null && child.signalCode === null) {
        const exited = once(child, 'exit');
        child.kill();
        await exited;
      }
      await rm(dir, { recursive: true, force: true });
    }
  });
}
