import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import test from 'node:test';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const flowPath = path.join(root, 'examples/flowise/flow.json');
const fixtureScript = path.join(root, 'examples/google_adk_python/prepare-fixture.mjs');
const serverScript = path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
const expectedTools = ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'];

function checkFlow(flow) {
  const mcp = flow.nodes.find((node) => node.id === 'customMCP_0');
  const agent = flow.nodes.find((node) => node.id === 'toolAgent_0');
  assert.ok(mcp, 'Flowise export must include the Knolo Custom MCP node');
  assert.ok(agent, 'Flowise export must include a Tool Agent');
  assert.ok(mcp.data.baseClasses.includes('Tool'));
  assert.ok(agent.data.baseClasses.includes('AgentExecutor'));
  assert.deepEqual(mcp.data.inputs.mcpServerConfig, {
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.4', '--config', '/absolute/path/to/knolo-mcp.json'],
  });
  assert.deepEqual(mcp.data.inputs.mcpActions, []);
  assert.equal(agent.data.inputs.model, '');
  assert.ok(agent.data.inputs.tools.includes('{{customMCP_0.data.instance}}'));
  const edge = flow.edges.find((item) =>
    item.source === 'customMCP_0' && item.target === 'toolAgent_0'
  );
  assert.ok(edge, 'Custom MCP tools must be connected to the Tool Agent');
  assert.equal(edge.type, 'buttonedge');
  assert.equal(edge.sourceHandle, 'customMCP_0-output-customMCP-Tool');
  assert.equal(edge.targetHandle, 'toolAgent_0-input-tools-Tool');
}

class McpClient {
  constructor(command, args) {
    this.child = spawn(command, args, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let newline;
      while ((newline = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, newline).trim();
        this.buffer = this.buffer.slice(newline + 1);
        if (!line) continue;
        const message = JSON.parse(line);
        if (message.id !== undefined && this.pending.has(message.id)) {
          const pending = this.pending.get(message.id);
          this.pending.delete(message.id);
          if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
          else pending.resolve(message.result);
        }
      }
    });
    this.child.stderr.setEncoding('utf8');
    this.stderr = '';
    this.child.stderr.on('data', (chunk) => { this.stderr += chunk; });
  }

  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timed out waiting for MCP method: ${method}. ${this.stderr}`));
      }, 15000);
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  notify(method, params = {}) {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async close() {
    const closed = new Promise((resolve) => this.child.once('close', resolve));
    this.child.stdin.end();
    if (this.child.exitCode === null) await closed;
  }
}

function resultJson(result) {
  if (result?.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const value = result?.content?.find((item) => item.type === 'text')?.text;
  assert.equal(typeof value, 'string', 'MCP tool should return a JSON text result');
  return JSON.parse(value);
}

test('Flowise export has valid MCP wiring and the pinned Knolo server works offline', async () => {
  const flow = JSON.parse(await readFile(flowPath, 'utf8'));
  checkFlow(flow);

  const { stdout } = await execFileAsync('node', [fixtureScript], { cwd: root });
  const configPath = stdout.trim();
  const tempDir = path.dirname(configPath);
  const command = process.env.KNOLO_MCP_COMMAND ?? 'node';
  const args = process.env.KNOLO_MCP_ARGS
    ? JSON.parse(process.env.KNOLO_MCP_ARGS)
    : [serverScript];

  try {
    const client = new McpClient(command, [...args, '--config', configPath]);
    try {
      await client.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'flowise-offline-smoke', version: '1.0.0' },
      });
      client.notify('notifications/initialized');

      const listed = await client.request('tools/list');
      assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), expectedTools);

      const verified = resultJson(await client.request('tools/call', {
        name: 'knolo_verify',
        arguments: { imageId: 'support-policy' },
      }));
      assert.equal(verified.results[0].valid, true);

      const searched = resultJson(await client.request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      }));
      assert.equal(searched.hits.length, 1);
      assert.match(searched.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(searched.hits[0].stateRoot, /^sha256-/);
      assert.match(searched.receipts[0].receiptId, /^qr_/);
      const config = JSON.parse(await readFile(configPath, 'utf8'));
      const receiptPath = path.join(config.auditDir, `${searched.receipts[0].receiptId}.json`);
      const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
      assert.equal(receipt.version, 'openclaw-knolo-query-v1');
      assert.equal(receipt.stateRoot, searched.hits[0].stateRoot);

      const fetched = resultJson(await client.request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: 'support-policy',
          objectId: searched.hits[0].objectId,
          stateRoot: searched.hits[0].stateRoot,
        },
      }));
      assert.match(fetched.content, /Annual enterprise refunds/);
    } finally {
      await client.close();
    }

    const config = JSON.parse(await readFile(configPath, 'utf8'));
    const blocker = path.join(tempDir, 'not-a-directory');
    await writeFile(blocker, 'block audit directory creation');
    config.auditDir = path.join(blocker, 'audit');
    const blockedConfig = path.join(tempDir, 'blocked-config.json');
    await writeFile(blockedConfig, JSON.stringify(config));

    const blocked = new McpClient(command, [...args, '--config', blockedConfig]);
    try {
      await blocked.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'flowise-offline-smoke', version: '1.0.0' },
      });
      blocked.notify('notifications/initialized');
      const denied = await blocked.request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'refunds', limit: 1 },
      });
      assert.ok(JSON.stringify(denied).includes('AUDIT_UNAVAILABLE'));
    } finally {
      await blocked.close();
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
