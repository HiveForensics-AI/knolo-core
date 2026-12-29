import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const box = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcp = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const temp = mkdtempSync(path.join(os.tmpdir(), 'knolo-restore-pack-'));
const output = path.join(here, 'verification');
const env = { ...process.env, HOME: temp, USERPROFILE: temp };
for (const name of Object.keys(env)) {
  if (
    name.startsWith('KNOLO_BOX_') ||
    name === 'KNOLO_MCP_CONFIG' ||
    name === 'GROK_HOME'
  )
    delete env[name];
}

function run(bin, args) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    env,
    encoding: 'utf8',
  });
  if (result.status !== 0)
    throw new Error(
      `${path.basename(bin)} ${args[0]} failed: ${result.stderr || result.error}`
    );
  return result.stdout;
}

function jsonFile(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

async function query(config) {
  const child = spawn(process.execPath, [mcp, '--config', config], {
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const lines = readline.createInterface({ input: child.stdout });
  const pending = new Map();
  let nextId = 1;
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });
  lines.on('line', (line) => {
    let response;
    try {
      response = JSON.parse(line);
    } catch {
      return;
    }
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    clearTimeout(request.timer);
    if (response.error)
      request.reject(new Error(JSON.stringify(response.error)));
    else request.resolve(response.result);
  });
  function request(method, params) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`MCP ${method} timed out: ${stderr}`));
      }, 20000);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }
  try {
    await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'backup-restore-pack', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );
    const result = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: 'restore drill', imageIds: ['skills'] },
    });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    const data = result.structuredContent;
    assert.ok(
      data.hits.some((hit) => /restore/i.test(hit.excerpt)),
      'expected a restore guidance hit'
    );
    const receiptId = data.receipts[0].receiptId;
    assert.match(receiptId, /^qr_/);
    return receiptId;
  } finally {
    lines.close();
    child.kill();
  }
}

try {
  const config = path.join(temp, 'box.config.json');
  const managed = path.join(temp, 'managed');
  const exported = path.join(temp, 'export');
  const audit = path.join(temp, 'audit');
  mkdirSync(managed);
  mkdirSync(audit);
  run(box, [
    'init',
    '--config',
    config,
    '--skills',
    path.join(here, 'skills'),
    '--managed-skills',
    managed,
    '--agent',
    'publisher',
  ]);
  run(box, ['build', '--config', config]);
  run(box, [
    'export',
    '--config',
    config,
    '--out',
    exported,
    '--license',
    'Apache-2.0',
  ]);

  const pins = jsonFile(path.join(temp, '.knolo/box/pins.json')).scopes.skills;
  const image = path.join(exported, 'skills.v5');
  const policy = path.join(temp, '.knolo/box/policy.json');
  const mount = path.join(temp, 'mount.json');
  writeFileSync(
    mount,
    JSON.stringify({
      agentId: 'pack-reader',
      auditDir: audit,
      mounts: [
        {
          id: 'skills',
          path: image,
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: policy,
          agents: ['pack-reader'],
          principal: 'box:reader',
        },
      ],
    })
  );
  const receiptId = await query(mount);
  const receipt = path.join(temp, 'search.receipt.json');
  run(cli, [
    'receipt',
    'export',
    receiptId,
    '--config',
    mount,
    '--redact',
    '--out',
    receipt,
  ]);
  const verification = JSON.parse(
    run(cli, ['receipt', 'verify', receipt, '--pack', image])
  );
  const citation = JSON.parse(
    run(cli, ['receipt', 'cite', receipt, '--pack', image])
  );
  assert.equal(verification.ok, true);
  assert.equal(verification.integrity, 'record-and-replay');
  assert.equal(verification.redactedCaller, true);
  assert.equal(citation.pack.byteSha256, pins.sha256);
  assert.equal(citation.pack.stateRoot, pins.stateRoot);
  const tampered = Buffer.from(readFileSync(image));
  tampered[tampered.length - 1] ^= 1;
  const altered = path.join(temp, 'altered.v5');
  writeFileSync(altered, tampered);
  const rejected = spawnSync(
    process.execPath,
    [cli, 'receipt', 'verify', receipt, '--pack', altered],
    { cwd: repo, env, encoding: 'utf8' }
  );
  assert.notEqual(rejected.status, 0, 'altered image must not verify');
  assert.match(rejected.stderr, /digest mismatch/i);

  mkdirSync(output, { recursive: true });
  copyFileSync(image, path.join(output, 'skills.v5'));
  copyFileSync(policy, path.join(output, 'policy.json'));
  copyFileSync(receipt, path.join(output, 'search.receipt.json'));
  for (const [file, value] of [
    ['pin.json', { sha256: pins.sha256, stateRoot: pins.stateRoot }],
    ['verify.json', verification],
    ['cite.json', citation],
  ])
    writeFileSync(
      path.join(output, file),
      `${JSON.stringify(value, null, 2)}\n`
    );
  console.log(
    JSON.stringify(
      {
        pin: pins.sha256,
        stateRoot: pins.stateRoot,
        receiptId,
        verified: verification.ok,
        alteredImageRejected: true,
      },
      null,
      2
    )
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
