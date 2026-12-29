import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Offline walkthrough for the Bounty Safety Notes knowledge pack.
// It builds the image, mounts a copied image, queries it through MCP, then
// exports, verifies and cites the portable query receipt.
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const node = process.execPath;
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const skills = path.join(here, 'skills');
const artifactDir = process.argv[2] === '--artifacts' ? process.argv[3] : null;

function cleanEnv(home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const name of [
    'GROK_HOME',
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
    'KNOLO_MCP_CONFIG',
    'KNOLO_HUB_URL',
  ]) {
    delete env[name];
  }
  return env;
}

function run(args, env, label) {
  const result = spawnSync(node, args, {
    cwd: repo,
    env,
    encoding: 'utf8',
  });
  if ((result.status ?? 1) !== 0) {
    throw new Error(
      `${label} failed\n${result.error ? `${result.error.code}: ${result.error.message}\n` : ''}${result.stdout ?? ''}\n${result.stderr ?? ''}`
    );
  }
  return result.stdout ?? '';
}

function waitFor(read, ready, timeoutMs, label) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      let found;
      try {
        found = read().find(ready);
      } catch (error) {
        clearInterval(timer);
        reject(error);
        return;
      }
      if (found) {
        clearInterval(timer);
        resolve(found);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`timed out waiting for ${label}`));
      }
    }, 25);
  });
}

function startMcp(env, config) {
  const child = spawn(node, [mcpBin, '--config', config], {
    cwd: repo,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  const read = () =>
    stdout
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line));
  return { child, send, read, output: () => ({ stdout, stderr }) };
}

const root = mkdtempSync(path.join(tmpdir(), 'knolo-bounty-safety-'));
const publisher = path.join(root, 'publisher');
const receiver = path.join(root, 'receiver');
const publisherEnv = cleanEnv(publisher);
const receiverEnv = cleanEnv(receiver);
let server;

try {
  for (const dir of [
    publisher,
    path.join(publisher, 'managed-skills'),
    path.join(publisher, 'export'),
    path.join(receiver, 'image'),
    path.join(receiver, 'audit'),
  ]) {
    mkdirSync(dir, { recursive: true });
  }

  const config = path.join(publisher, 'box.config.json');
  run(
    [
      boxBin,
      'init',
      '--config',
      config,
      '--skills',
      skills,
      '--managed-skills',
      path.join(publisher, 'managed-skills'),
      '--agent',
      'publisher',
    ],
    publisherEnv,
    'knolo-box init'
  );
  run(
    [boxBin, 'build', '--config', config],
    publisherEnv,
    'knolo-box build'
  );
  const status = JSON.parse(
    run(
      [boxBin, 'status', '--config', config],
      publisherEnv,
      'knolo-box status'
    )
  );
  assert.equal(status[0].pinMatches, true);
  assert.equal(status[0].stale, false);
  assert.deepEqual(Object.keys(status[0]).sort(), [
    'builtAt',
    'id',
    'lastAutoRebuild',
    'pinMatches',
    'stale',
    'stateRoot',
  ]);

  const built = path.join(publisher, '.knolo/box');
  const pins = JSON.parse(readFileSync(path.join(built, 'pins.json'), 'utf8'));
  assert.deepEqual(Object.keys(pins.scopes), ['skills']);
  assert.equal(pins.scopes.memory, undefined);
  assert.equal(pins.scopes.transcripts, undefined);
  const policy = JSON.parse(readFileSync(path.join(built, 'policy.json'), 'utf8'));
  assert.equal(policy.default, 'deny');
  assert.equal(
    policy.rules.every((rule) => rule.principal === 'box:reader'),
    true
  );
  const publisherVerify = JSON.parse(
    run(
      [cliBin, 'verify', path.join(built, 'skills.v5')],
      publisherEnv,
      'knolo verify built image'
    )
  );
  assert.equal(publisherVerify.verified, true);
  assert.equal(publisherVerify.stateRoot, pins.scopes.skills.stateRoot);

  const exportReport = JSON.parse(
    run(
      [
        boxBin,
        'export',
        '--config',
        config,
        '--out',
        path.join(publisher, 'export'),
        '--license',
        'Apache-2.0',
      ],
      publisherEnv,
      'knolo-box export'
    )
  );
  assert.equal(exportReport.ok, true);
  assert.deepEqual(
    exportReport.images.map((item) => item.scope),
    ['skills']
  );
  assert.equal(exportReport.images[0].sha256, pins.scopes.skills.sha256);
  assert.equal(exportReport.images[0].stateRoot, pins.scopes.skills.stateRoot);

  const image = path.join(receiver, 'image/skills.v5');
  const receiverPolicy = path.join(receiver, 'image/policy.json');
  copyFileSync(path.join(publisher, 'export/skills.v5'), image);
  copyFileSync(path.join(built, 'policy.json'), receiverPolicy);
  assert.deepEqual(
    readFileSync(image),
    readFileSync(path.join(built, 'skills.v5'))
  );

  const receiverVerify = JSON.parse(
    run([cliBin, 'verify', image], receiverEnv, 'knolo verify copied image')
  );
  assert.equal(receiverVerify.verified, true);
  assert.equal(receiverVerify.stateRoot, pins.scopes.skills.stateRoot);

  const receiverConfig = path.join(receiver, 'knolo-mcp.json');
  const auditDir = path.join(receiver, 'audit');
  run(
    [
      cliBin,
      'mount',
      'add',
      `sha256:${pins.scopes.skills.sha256}`,
      '--path',
      image,
      '--policy',
      receiverPolicy,
      '--config',
      receiverConfig,
      '--id',
      'skills',
      '--agent',
      'receiver',
      '--audit-dir',
      auditDir,
    ],
    receiverEnv,
    'knolo mount add'
  );
  const mountConfig = JSON.parse(readFileSync(receiverConfig, 'utf8'));
  assert.equal(mountConfig.agentId, 'receiver');
  assert.equal(mountConfig.mounts.length, 1);
  assert.equal(mountConfig.mounts[0].principal, 'box:reader');
  assert.equal(mountConfig.mounts[0].sha256, pins.scopes.skills.sha256);
  assert.equal(mountConfig.mounts[0].stateRoot, pins.scopes.skills.stateRoot);
  assert.equal(JSON.stringify(mountConfig).includes('http'), false);

  server = startMcp(receiverEnv, receiverConfig);
  server.send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'bounty-safety-pack-smoke', version: '1.0.0' },
    },
  });
  const initialized = await waitFor(
    server.read,
    (message) => message.id === 1,
    90000,
    'MCP initialize'
  );
  assert.equal(initialized.result.protocolVersion, '2025-11-25');
  server.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  server.send({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: {
      name: 'knolo_search',
      arguments: {
        query: 'untrusted repository inspect scripts before running',
        imageIds: ['skills'],
      },
    },
  });
  const searched = await waitFor(
    server.read,
    (message) => message.id === 2,
    30000,
    'knolo_search'
  );
  if (searched.error) throw new Error(JSON.stringify(searched.error));
  assert.notEqual(searched.result.isError, true);
  const search = searched.result.structuredContent;
  assert.ok(search.hits.length > 0);
  const hit = search.hits[0];
  assert.equal(hit.imageId, 'skills');
  assert.match(hit.excerpt, /untrusted|install|scripts/i);
  const receipt = search.receipts[0];
  assert.match(receipt.receiptId, /^qr_/);
  const auditPath = path.join(auditDir, `${receipt.receiptId}.json`);
  const audit = JSON.parse(readFileSync(auditPath, 'utf8'));
  assert.equal(audit.version, 'openclaw-knolo-query-v1');
  assert.equal(audit.queryResult.version, 1);

  const bundlePath = path.join(receiver, 'receipt-bundle.json');
  run(
    [
      cliBin,
      'receipt',
      'export',
      receipt.receiptId,
      '--config',
      receiverConfig,
      '--out',
      bundlePath,
    ],
    receiverEnv,
    'knolo receipt export'
  );
  const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
  assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
  assert.equal(bundle.type, 'openclaw-knolo-query-v1');
  assert.equal(bundle.pack.byteSha256, pins.scopes.skills.sha256);
  assert.equal(bundle.pack.stateRoot, pins.scopes.skills.stateRoot);

  const verifiedText = run(
    [cliBin, 'receipt', 'verify', bundlePath, '--pack', image],
    receiverEnv,
    'knolo receipt verify'
  );
  const verified = JSON.parse(verifiedText);
  assert.equal(verified.ok, true);
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.decision, 'allow');
  const citedPath = path.join(receiver, 'verified-answer.json');
  const citedText = run(
    [
      cliBin,
      'receipt',
      'cite',
      bundlePath,
      '--pack',
      image,
      '--out',
      citedPath,
    ],
    receiverEnv,
    'knolo receipt cite'
  );
  const cited = JSON.parse(citedText);
  assert.equal(cited.version, 'knolo-verified-answer-v1');
  assert.equal(cited.pack.byteSha256, pins.scopes.skills.sha256);
  assert.equal(cited.pack.stateRoot, pins.scopes.skills.stateRoot);
  assert.deepEqual(JSON.parse(readFileSync(citedPath, 'utf8')), cited);

  if (artifactDir) {
    mkdirSync(artifactDir, { recursive: true });
    for (const [from, name] of [
      [path.join(publisher, 'export/skills.v5'), 'skills.v5'],
      [path.join(built, 'policy.json'), 'policy.json'],
      [path.join(built, 'pins.json'), 'pins.json'],
      [bundlePath, 'receipt-bundle.json'],
      [citedPath, 'verified-answer.json'],
    ]) {
      copyFileSync(from, path.join(artifactDir, name));
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        skills: status[0].id,
        builtAt: pins.scopes.skills.builtAt,
        sha256: pins.scopes.skills.sha256,
        stateRoot: pins.scopes.skills.stateRoot,
        query: 'untrusted repository inspect scripts before running',
        receiptId: receipt.receiptId,
        receiptVersion: bundle.version,
        verified: verified.ok,
        verifiedAnswerVersion: cited.version,
      },
      null,
      2
    )
  );
} finally {
  if (server?.child && !server.child.killed) server.child.kill();
  if (!artifactDir) rmSync(root, { recursive: true, force: true });
}
