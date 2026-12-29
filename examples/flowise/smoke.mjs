import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const flowPath = path.join(repoRoot, 'examples/flowise/flow.json');
const fixtureScript = path.join(
  repoRoot,
  'examples/google_adk_python/prepare-fixture.mjs'
);

const EXPECTED_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];
const GRAPH_TOOLS = [
  'knolo_cortex_verify',
  'knolo_kar_evaluate',
  'knolo_kar_verify',
];

function resolveLaunch(configPath) {
  const cmd = process.env.KNOLO_MCP_COMMAND ?? 'node';
  const rawArgs = process.env.KNOLO_MCP_ARGS;
  const baseArgs = rawArgs
    ? JSON.parse(rawArgs)
    : [path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs')];
  return { command: cmd, args: [...baseArgs, '--config', configPath] };
}

class StdioMcpClient {
  constructor(command, args) {
    this.child = spawn(command, args, {
      cwd: repoRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.nextId = 1;
    this.pending = new Map();
    this.buf = '';
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => {
      this.buf += chunk;
      let idx;
      while ((idx = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, idx).trim();
        this.buf = this.buf.slice(idx + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      }
    });
  }

  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP timeout on ${method}`));
      }, 15000);
      this.pending.set(id, {
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  notify(method, params = {}) {
    this.child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
    );
  }

  async close() {
    this.child.stdin.end();
    await new Promise((resolve) => this.child.once('close', resolve));
  }
}

function toolJson(res) {
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent;
  }
  const text = res.content?.[0]?.text;
  if (typeof text === 'string') return JSON.parse(text);
  throw new Error(`Unexpected tool result: ${JSON.stringify(res)}`);
}

test('Flowise CustomMCP flow matches published pin and serves verified Knolo search offline', async () => {
  const flow = JSON.parse(await readFile(flowPath, 'utf8'));
  const mcpNode = flow.nodes.find((n) => n.id === 'customMCP_0');
  const agentNode = flow.nodes.find((n) => n.id === 'toolAgent_0');
  assert.ok(mcpNode && agentNode);
  assert.deepEqual(mcpNode.data.inputs.mcpServerConfig, {
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.4', '--config', '/absolute/knolo-mcp.json'],
  });
  assert.equal(agentNode.data.inputs.model, '');

  const { stdout } = await execFileAsync('node', [fixtureScript], {
    cwd: repoRoot,
  });
  const configPath = stdout.trim();
  const tempRoot = path.dirname(configPath);

  try {
    const { command, args } = resolveLaunch(configPath);
    const client = new StdioMcpClient(command, args);
    try {
      await client.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'flowise-smoke', version: '1.0.0' },
      });
      client.notify('notifications/initialized');

      const { tools } = await client.request('tools/list');
      const names = tools.map((t) => t.name).sort();
      assert.deepEqual(names, EXPECTED_TOOLS);
      for (const g of GRAPH_TOOLS) assert.ok(!names.includes(g));

      const verifyBody = toolJson(
        await client.request('tools/call', {
          name: 'knolo_verify',
          arguments: { imageId: 'support-policy' },
        })
      );
      assert.equal(verifyBody.results[0].valid, true);

      const searchRes = await client.request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      });
      assert.ok(!searchRes.isError);
      const searchBody = toolJson(searchRes);
      assert.equal(searchBody.hits.length, 1);
      assert.match(searchBody.hits[0].excerpt, /Annual enterprise refunds/);
      assert.ok(searchBody.hits[0].stateRoot.startsWith('sha256-'));
      assert.ok(searchBody.receipts[0].receiptId.startsWith('qr_'));

      const getBody = toolJson(
        await client.request('tools/call', {
          name: 'knolo_get',
          arguments: {
            imageId: 'support-policy',
            objectId: searchBody.hits[0].objectId,
            stateRoot: searchBody.hits[0].stateRoot,
          },
        })
      );
      assert.match(getBody.content, /Annual enterprise refunds/);
    } finally {
      await client.close();
    }

    // Check fail-closed AUDIT_UNAVAILABLE when auditDir is unwritable
    const cfg = JSON.parse(await readFile(configPath, 'utf8'));
    const blocker = path.join(tempRoot, 'not-a-directory');
    await writeFile(blocker, 'blocked');
    cfg.auditDir = path.join(blocker, 'audit');
    const blockedPath = path.join(tempRoot, 'knolo-mcp-blocked.json');
    await writeFile(blockedPath, JSON.stringify(cfg));

    const blockedLaunch = resolveLaunch(blockedPath);
    const blockedClient = new StdioMcpClient(
      blockedLaunch.command,
      blockedLaunch.args
    );
    try {
      await blockedClient.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'flowise-smoke', version: '1.0.0' },
      });
      blockedClient.notify('notifications/initialized');
      const failRes = await blockedClient.request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'refunds', limit: 1 },
      });
      assert.ok(JSON.stringify(failRes).includes('AUDIT_UNAVAILABLE'));
    } finally {
      await blockedClient.close();
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
