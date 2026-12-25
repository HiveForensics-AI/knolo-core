import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const example = JSON.parse(
  await readFile(path.join(here, 'claude_desktop_config.json'), 'utf8')
);
const server = example.mcpServers.knolo;
if (!server || server.command !== 'npx') {
  throw new Error('Claude Desktop example must start npx');
}
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
if (configFlag < 0 || !path.isAbsolute(exampleConfig)) {
  throw new Error('Claude Desktop config path must be absolute');
}

const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);
const auditDir = path.join(tmpdir(), 'knolo-claude-desktop-audit');
await mkdir(auditDir, { recursive: true });
const configPath = path.join(auditDir, 'knolo-mcp.json');
const config = {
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
};
await writeFile(configPath, `${JSON.stringify(config)}\n`);

const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
if (!existsSync(mcpBin)) {
  console.error('Missing packages/mcp/bin/knolo-mcp.mjs. Run npm run build --workspace @knolo/mcp first.');
  process.exit(1);
}

const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
  cwd: repoRoot,
  stdio: ['pipe', 'pipe', 'pipe'],
});
let stderr = '';
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString('utf8');
});

const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
const pending = new Map();
let nextId = 1;
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }
  if (msg.id !== undefined && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});

function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for ${method}`));
    }, 10000);
    pending.set(id, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}
function notify(method, params = {}) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
}

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'knolo-claude-desktop-smoke', version: '1.0.0' },
  });
  notify('notifications/initialized');

  const listed = await request('tools/list');
  const names = (listed.tools || []).map((t) => t.name).sort();
  for (const required of ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']) {
    if (!names.includes(required)) {
      throw new Error(`Missing required tool: ${required}`);
    }
  }

  const searchRes = await request('tools/call', {
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds', limit: 4 },
  });
  if (searchRes.isError) {
    throw new Error(`knolo_search failed: ${JSON.stringify(searchRes)}`);
  }
  const textBlock = (searchRes.content || []).find((c) => c.type === 'text')?.text || '';
  const payload = searchRes.structuredContent || JSON.parse(textBlock);
  const excerpt = payload.hits?.[0]?.excerpt ?? '';
  const receiptId = payload.hits?.[0]?.receiptId ?? '';

  console.log(
    JSON.stringify({
      modelCalled: false,
      tools: names,
      excerpt,
      receiptId,
      imageId: payload.hits?.[0]?.imageId ?? null,
    })
  );

  if (!excerpt.includes('Annual enterprise refunds')) {
    throw new Error(`Unexpected excerpt: ${excerpt}`);
  }
  if (!receiptId.startsWith('qr_')) {
    throw new Error(`Missing qr_ receiptId: ${receiptId}`);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  if (stderr) console.error(stderr.trim());
  process.exitCode = 1;
} finally {
  rl.close();
  child.kill();
}
