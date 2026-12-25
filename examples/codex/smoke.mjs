import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
if (!existsSync(mcpBin)) {
  console.error(
    `Missing MCP binary at ${mcpBin}. Run npm run build --workspace @knolo/mcp first.`
  );
  process.exit(1);
}

// The shipped config must match the shape Codex reads: a
// [mcp_servers.knolo] table in config.toml whose command launches the
// published MCP server over stdio with an absolute --config path.
const shipped = readFileSync(path.join(here, 'config.toml'), 'utf8');
if (!/^\[mcp_servers\.knolo\]$/m.test(shipped))
  throw new Error('config.toml is missing [mcp_servers.knolo]');
const command = shipped.match(/^command\s*=\s*"([^"]+)"/m)?.[1];
if (command !== 'npx') throw new Error(`unexpected command: ${command}`);
const argsLine = shipped.match(/^args\s*=\s*\[(.*)\]$/m)?.[1] ?? '';
const args = [...argsLine.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
if (!args.includes('-y')) throw new Error('config.toml args must include -y');
const mcpVersion = JSON.parse(
  readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
).version;
if (!args.includes(`@knolo/mcp@${mcpVersion}`)) {
  throw new Error(`config.toml must pin @knolo/mcp@${mcpVersion}`);
}
const configArg = args.indexOf('--config');
if (configArg < 0 || !path.isAbsolute(args[configArg + 1] ?? '')) {
  throw new Error('config.toml --config must be an absolute path');
}

// Build a one-chunk fixture image and mount it the way the Codex
// config would, then drive the server over stdio like Codex does.
const dir = mkdtempSync(path.join(tmpdir(), 'knolo-codex-'));
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'mcp:reader', kind: 'chunk' },
  ],
};
const image = createKnowledgeImageV5({
  actor: 'codex-fixture',
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode(
        'Codex fixture note: a pinned Knowledge Image mounts locally over stdio, ' +
          'and every search returns a receipt that names the image state root.'
      ),
      meta: { path: 'codex/fixture.md', license: 'Apache-2.0' },
    },
  ],
});
const imagePath = path.join(dir, 'fixture.v5');
const policyPath = path.join(dir, 'policy.json');
const auditDir = path.join(dir, 'audit');
writeFileSync(imagePath, image.bytes);
writeFileSync(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
const configPath = path.join(dir, 'knolo-mcp.json');
writeFileSync(
  configPath,
  `${JSON.stringify(
    {
      agentId: 'codex',
      auditDir,
      mounts: [
        {
          id: 'fixture',
          path: imagePath,
          sha256: createHash('sha256').update(image.bytes).digest('hex'),
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['codex'],
          principal: 'mcp:reader',
        },
      ],
    },
    null,
    2
  )}\n`
);

const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
  stdio: ['pipe', 'pipe', 'pipe'],
});
let stderr = '';
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString('utf8');
});
const rl = readline.createInterface({
  input: child.stdout,
  crlfDelay: Infinity,
});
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
    if (msg.error)
      reject(new Error(msg.error.message || JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});
function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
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
}
function notify(method, params = {}) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
}
function payloadOf(result) {
  if (result?.structuredContent) return result.structuredContent;
  const text =
    (result?.content || []).find((block) => block.type === 'text')?.text || '';
  return JSON.parse(text);
}

try {
  const initialized = await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'codex', version: '0.0.0' },
  });
  if (initialized.serverInfo?.name !== 'knolo') {
    throw new Error(
      `unexpected server: ${JSON.stringify(initialized.serverInfo)}`
    );
  }
  notify('notifications/initialized');

  const listed = await request('tools/list');
  const names = (listed.tools || []).map((tool) => tool.name).sort();
  for (const required of [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]) {
    if (!names.includes(required))
      throw new Error(`Missing required tool: ${required}`);
  }

  const searched = await request('tools/call', {
    name: 'knolo_search',
    arguments: { query: 'codex fixture pinned receipt', limit: 4 },
  });
  if (searched.isError)
    throw new Error(`knolo_search failed: ${JSON.stringify(searched)}`);
  const searchPayload = payloadOf(searched);
  const hit = searchPayload.hits?.[0];
  if (!hit) throw new Error('knolo_search returned no hits');
  if (!hit.excerpt.includes('Codex fixture')) {
    throw new Error(`Unexpected excerpt: ${hit.excerpt}`);
  }
  if (hit.stateRoot !== image.stateRoot) {
    throw new Error(
      `hit stateRoot ${hit.stateRoot} does not match the pin ${image.stateRoot}`
    );
  }
  const receiptId =
    searchPayload.receipts?.[0]?.receiptId ?? hit.receiptId ?? '';
  if (!receiptId.startsWith('qr_'))
    throw new Error(`Missing qr_ receiptId: ${receiptId}`);

  const verified = await request('tools/call', {
    name: 'knolo_verify',
    arguments: { imageId: 'fixture' },
  });
  if (verified.isError)
    throw new Error(`knolo_verify failed: ${JSON.stringify(verified)}`);
  const verifyPayload = payloadOf(verified);
  if (verifyPayload.results?.[0]?.valid !== true) {
    throw new Error(
      `knolo_verify did not accept the fixture: ${JSON.stringify(verifyPayload)}`
    );
  }

  const status = await request('tools/call', {
    name: 'knolo_status',
    arguments: {},
  });
  if (status.isError)
    throw new Error(`knolo_status failed: ${JSON.stringify(status)}`);
  const statusPayload = payloadOf(status);
  if (statusPayload.mounts?.[0]?.stateRoot !== image.stateRoot) {
    throw new Error('knolo_status does not report the pinned state root');
  }

  console.log(
    JSON.stringify({
      ok: true,
      host: 'codex',
      tools: names,
      stateRoot: image.stateRoot,
      receiptId,
    })
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (stderr) console.error(stderr.trim());
  process.exitCode = 1;
} finally {
  rl.close();
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
