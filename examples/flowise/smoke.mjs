import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

// The Flowise Custom MCP node starts the stdio command from the config below.
// The host owns the model. This smoke starts that command, lists the tools,
// and runs one search. It does not start Flowise and does not call a model.

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const PUBLISHED_COMMAND = 'npx';
const PUBLISHED_ARGS = [
  '-y',
  '@knolo/mcp@0.2.7',
  '--config',
  '/absolute/knolo-mcp.json',
];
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

function fail(message) {
  throw new Error(message);
}

async function readFixture() {
  const text = await readFile(path.join(here, 'custom-mcp.json'), 'utf8');
  const server = JSON.parse(text);
  if (server.command !== PUBLISHED_COMMAND) {
    fail(`Custom MCP command ${server.command}`);
  }
  if (JSON.stringify(server.args) !== JSON.stringify(PUBLISHED_ARGS)) {
    fail(`Custom MCP args ${JSON.stringify(server.args)}`);
  }
  for (const banned of ['http', 'url', 'port']) {
    if (text.includes(banned)) {
      fail(`Custom MCP config must stay stdio only, found ${banned}`);
    }
  }
  return server;
}

async function mcpConfigPath() {
  const raw = (process.env.KNOLO_MCP_CONFIG ?? '').trim();
  if (raw) {
    if (!path.isAbsolute(raw)) {
      fail('KNOLO_MCP_CONFIG must be an absolute path.');
    }
    return raw;
  }
  // Offline default: mount the two-chunk demo image and its deny-default
  // policy that already ship with examples/glama.
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-flowise-'));
  const auditDir = path.join(dir, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(dir, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'mcp',
        auditDir,
        mounts: [
          {
            id: 'glama-demo',
            path: path.join(demoDir, 'demo.v5'),
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['mcp'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  return configPath;
}

function commandArgs(fixture, configPath) {
  const command = process.env.KNOLO_MCP_COMMAND || fixture.command;
  const raw = process.env.KNOLO_MCP_ARGS;
  const args = raw ? JSON.parse(raw) : [...fixture.args];
  if (!Array.isArray(args) || !args.every((item) => typeof item === 'string')) {
    fail('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  const index = args.indexOf('--config');
  if (index === -1) {
    args.push('--config', configPath);
  } else if (index + 1 >= args.length) {
    args.push(configPath);
  } else {
    args[index + 1] = configPath;
  }
  return { command, args };
}

function jsonLineBody(result) {
  if (result.structuredContent) {
    return result.structuredContent;
  }
  const text = (result.content ?? []).find((block) => block.type === 'text');
  if (!text || typeof text.text !== 'string') {
    fail('search result has no body');
  }
  return JSON.parse(text.text);
}

async function runSearch(command, args, configPath) {
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });

  const lines = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  const pending = new Map();
  let nextId = 1;
  child.on('error', (error) => {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  });
  lines.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (message.id === undefined || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) {
      reject(new Error(message.error.message || JSON.stringify(message.error)));
    } else {
      resolve(message.result);
    }
  });

  const request = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}`));
      }, 15000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });

  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'knolo-flowise-smoke', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`
    );

    const listed = await request('tools/list');
    const names = (listed.tools ?? []).map((tool) => tool.name).sort();
    if (JSON.stringify(names) !== JSON.stringify(EXPECTED_TOOLS)) {
      fail(`tools ${names}`);
    }
    for (const graphTool of GRAPH_TOOLS) {
      if (names.includes(graphTool)) {
        fail(`unexpected graph tool ${graphTool}`);
      }
    }

    const result = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: 'enterprise refunds', limit: 4 },
    });
    if (result.isError) {
      fail(JSON.stringify(result).slice(0, 500));
    }
    return { names, body: jsonLineBody(result) };
  } catch (error) {
    if (stderr.trim()) process.stderr.write(`${stderr.trim()}\n`);
    throw error;
  } finally {
    lines.close();
    child.stdin.end();
    child.kill();
  }
}

async function assertSearch(configPath, body) {
  const hits = body.hits;
  if (!Array.isArray(hits) || hits.length !== 1) {
    fail(`hits ${JSON.stringify(hits)}`);
  }
  const hit = hits[0];
  const excerpt = String(hit.excerpt ?? '');
  if (!excerpt.includes('Annual enterprise refunds')) {
    fail(`excerpt ${JSON.stringify(excerpt)}`);
  }
  if (typeof hit.objectId !== 'string' || !hit.objectId) {
    fail(`objectId ${JSON.stringify(hit.objectId)}`);
  }
  if (typeof hit.stateRoot !== 'string' || !hit.stateRoot.startsWith('sha256-')) {
    fail(`stateRoot ${JSON.stringify(hit.stateRoot)}`);
  }
  const receipts = body.receipts;
  if (!Array.isArray(receipts) || receipts.length === 0) {
    fail('missing receipt');
  }
  const receiptRow = receipts[0];
  const receiptId = receiptRow?.receiptId;
  if (typeof receiptId !== 'string' || !receiptId.startsWith('qr_')) {
    fail(`receiptId ${JSON.stringify(receiptId)}`);
  }
  if (receiptRow.stateRoot !== hit.stateRoot) {
    fail(`receipt stateRoot ${JSON.stringify(receiptRow.stateRoot)}`);
  }
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const receipt = JSON.parse(
    await readFile(path.join(config.auditDir, `${receiptId}.json`), 'utf8')
  );
  if (receipt.version !== 'openclaw-knolo-query-v1') {
    fail(`receipt version ${JSON.stringify(receipt.version)}`);
  }
  return { excerpt, receiptId };
}

try {
  const fixture = await readFixture();
  const configPath = await mcpConfigPath();
  const { command, args } = commandArgs(fixture, configPath);
  const { names, body } = await runSearch(command, args, configPath);
  const { excerpt, receiptId } = await assertSearch(configPath, body);
  process.stdout.write(
    `${JSON.stringify({
      tools: names,
      excerpt,
      receiptId,
      modelCalled: false,
    })}\n`
  );
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`
  );
  if (error?.code === 'ENOENT') {
    process.stderr.write(
      'Set KNOLO_MCP_COMMAND and KNOLO_MCP_ARGS to start a local checkout instead of npx.\n'
    );
  }
  process.exitCode = 1;
}
