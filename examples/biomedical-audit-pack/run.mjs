import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { auditDesign, exampleManifest } from './audit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const box = path.join(root, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(root, 'packages/cli/bin/knolo.mjs');
const mcp = path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
const work = mkdtempSync(path.join(tmpdir(), 'knolo-bio-audit-'));
const out = process.argv[2] ? path.resolve(process.argv[2]) : null;
// Do not inherit private Box sources, credentials, or host-specific mounts.
const env = {
  PATH: process.env.PATH,
  HOME: work,
  GROK_HOME: path.join(work, 'grok'),
};
if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
const sha = (file) =>
  createHash('sha256').update(readFileSync(file)).digest('hex');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const save = (file, object) =>
  writeFileSync(file, JSON.stringify(object, null, 2) + '\n');
function command(bin, args, e = env, expectedError) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: work,
    env: e,
    encoding: 'utf8',
    timeout: 120000,
  });
  if (expectedError) {
    assert.ok(result.status !== null && result.status !== 0, result.stdout);
    assert.match(result.stdout + result.stderr, expectedError);
  } else {
    assert.equal(
      result.status,
      0,
      result.stdout + result.stderr + (result.error ?? '')
    );
  }
  return result.stdout;
}
function build(alias) {
  const home = path.join(work, alias + '-home');
  const skills = path.join(home, 'skills', alias);
  mkdirSync(skills, { recursive: true });
  mkdirSync(path.join(home, 'grok'));
  cpSync(
    path.join(here, 'sources', alias + '.md'),
    path.join(skills, 'SKILL.md')
  );
  const e = { ...env, HOME: home, GROK_HOME: path.join(home, 'grok') };
  const config = path.join(home, 'box.config.json');
  command(
    box,
    [
      'init',
      '--config',
      config,
      '--skills',
      path.join(home, 'skills'),
      '--tolerant',
    ],
    e
  );
  command(box, ['build', '--config', config], e);
  const exported = path.join(home, 'export');
  command(
    box,
    [
      'export',
      '--config',
      config,
      '--out',
      exported,
      '--license',
      'Apache-2.0',
    ],
    e
  );
  const artifact = path.join(work, alias + '.v5');
  const policy = path.join(work, alias + '.policy.json');
  cpSync(path.join(exported, 'skills.v5'), artifact);
  cpSync(path.join(home, '.knolo/box/policy.json'), policy);
  const inspected = JSON.parse(command(cli, ['inspect', artifact]));
  assert.match(inspected.stateRoot, /^sha256-[a-f0-9]{64}$/);
  return {
    alias,
    artifact,
    policy,
    stateRoot: inspected.stateRoot,
    sha256: sha(artifact),
  };
}
async function query(config, packs) {
  const child = spawn(process.execPath, [mcp, '--config', config], {
    cwd: work,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let id = 0;
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const lines = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  lines.on('line', (line) => {
    const message = JSON.parse(line);
    const p = pending.get(message.id);
    if (!p) return;
    pending.delete(message.id);
    clearTimeout(p.timer);
    if (message.error) p.reject(new Error(JSON.stringify(message.error)));
    else p.resolve(message.result);
  });
  const send = (message) =>
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  function request(method, params) {
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(method + ' timed out: ' + stderr));
      }, 20000);
      pending.set(requestId, { resolve, reject, timer });
      send({ id: requestId, method, params });
    });
  }
  try {
    const initialized = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'biomedical-audit-demo', version: '1.0.0' },
    });
    assert.equal(initialized.serverInfo.name, 'knolo');
    send({ method: 'notifications/initialized' });
    const questions = {
      'ms-qc': 'analytical release gate',
      validation: 'donor isolation gate',
      decision: 'conditional release rule',
    };
    const receipts = [];
    for (const pack of packs) {
      const result = await request('tools/call', {
        name: 'knolo_search',
        arguments: {
          query: questions[pack.alias],
          imageIds: [pack.alias],
          limit: 1,
        },
      });
      assert.notEqual(result.isError, true, JSON.stringify(result));
      const hit = result.structuredContent.hits[0];
      assert.equal(hit.imageId, pack.alias);
      assert.equal(hit.stateRoot, pack.stateRoot);
      const loaded = await request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: hit.imageId,
          objectId: hit.objectId,
          stateRoot: hit.stateRoot,
        },
      });
      assert.notEqual(loaded.isError, true);
      assert.ok(
        loaded.structuredContent.content.includes(questions[pack.alias])
      );
      const receiptId = result.structuredContent.receipts[0].receiptId;
      assert.match(receiptId, /^qr_/);
      receipts.push({ pack, receiptId, question: questions[pack.alias] });
    }
    return receipts;
  } finally {
    lines.close();
    for (const p of pending.values()) clearTimeout(p.timer);
    child.kill();
  }
}
try {
  if (out && existsSync(out))
    throw new Error('Output directory must not exist.');
  const packs = ['ms-qc', 'validation', 'decision'].map(build);
  assert.equal(new Set(packs.map((p) => p.stateRoot)).size, 3);
  const members = path.join(work, 'members.json');
  const composition = path.join(work, 'composition');
  save(members, {
    format: 'composition-members-1',
    version: 1,
    members: packs
      .slice(0, 2)
      .map((p) => ({ alias: p.alias, kind: 'v5-image', path: p.artifact })),
  });
  command(cli, [
    'compose',
    'create',
    '--members',
    members,
    '--host',
    packs[2].artifact,
    '--out',
    composition,
  ]);
  assert.match(command(cli, ['compose', 'verify', composition]), /VERIFIED/);
  const record = json(path.join(composition, 'composition.json'));
  assert.equal(record.host.stateRoot, packs[2].stateRoot);
  for (const pack of packs.slice(0, 2)) {
    assert.equal(
      record.members.find((m) => m.alias === pack.alias).stateRoot,
      pack.stateRoot
    );
  }
  const attestation = path.join(composition, 'attestation.json');
  command(cli, [
    'attest',
    'create',
    '--composition',
    composition,
    '--subject',
    'composition',
    '--statement',
    'cited',
    '--out',
    attestation,
  ]);
  assert.match(
    command(cli, [
      'attest',
      'verify',
      attestation,
      '--composition',
      composition,
    ]),
    /VERIFIED/
  );
  assert.equal(json(attestation).compositionRoot, record.compositionRoot);
  assert.equal(json(attestation).statement, 'cited');
  for (const pack of packs.slice(0, 2)) {
    const target = path.join(composition, 'members', pack.alias + '.knolo');
    const bytes = readFileSync(target);
    const mutated = Buffer.from(bytes);
    mutated[mutated.length - 1] ^= 1;
    writeFileSync(target, mutated);
    command(
      cli,
      ['compose', 'verify', composition],
      env,
      /COMPOSITION_DIGEST_MISMATCH/
    );
    writeFileSync(target, bytes);
    assert.match(command(cli, ['compose', 'verify', composition]), /VERIFIED/);
  }
  const config = path.join(work, 'knolo-mcp.json');
  for (const pack of packs) {
    command(cli, [
      'mount',
      'add',
      'sha256:' + pack.sha256,
      '--path',
      pack.artifact,
      '--policy',
      pack.policy,
      '--config',
      config,
      '--id',
      pack.alias,
      '--agent',
      'biomedical-audit-demo',
      '--audit-dir',
      path.join(work, 'audit'),
    ]);
  }
  assert.equal(json(config).mounts.length, 3);
  const receipts = await query(config, packs);
  const verified = [];
  for (const { pack, receiptId, question } of receipts) {
    const bundle = path.join(work, pack.alias + '.receipt.json');
    const citation = path.join(work, pack.alias + '.citation.json');
    command(cli, [
      'receipt',
      'export',
      receiptId,
      '--config',
      config,
      '--out',
      bundle,
      '--redact',
    ]);
    const verifyOutput = command(cli, [
      'receipt',
      'verify',
      bundle,
      '--pack',
      pack.artifact,
    ]);
    writeFileSync(path.join(work, pack.alias + '.verify.json'), verifyOutput);
    command(cli, [
      'receipt',
      'cite',
      bundle,
      '--pack',
      pack.artifact,
      '--out',
      citation,
    ]);
    const cite = json(citation);
    assert.equal(cite.pack.stateRoot, pack.stateRoot);
    assert.equal(cite.pack.byteSha256, pack.sha256);
    assert.equal(cite.bundleSha256, 'sha256-' + sha(bundle));
    const wrong = packs.find((p) => p.alias !== pack.alias);
    const rejected = spawnSync(
      process.execPath,
      [cli, 'receipt', 'cite', bundle, '--pack', wrong.artifact],
      { cwd: work, env, encoding: 'utf8', timeout: 20000 }
    );
    assert.ok(rejected.status !== null && rejected.status !== 0);
    assert.equal(rejected.stdout.trim(), '');
    verified.push({
      alias: pack.alias,
      question,
      stateRoot: pack.stateRoot,
      sha256: pack.sha256,
      bundleSha256: cite.bundleSha256,
      wrongPackRejected: true,
    });
  }
  for (const pack of packs) assert.equal(sha(pack.artifact), pack.sha256);
  const report = {
    syntheticStudyAudit: auditDesign(exampleManifest()),
    compositionRoot: record.compositionRoot,
    attestation: 'cited',
    originalImagesUnchanged: true,
    changedMembersRejected: 2,
    verified,
  };
  if (out) {
    mkdirSync(out, { recursive: false });
    for (const pack of packs) {
      for (const name of [
        pack.alias + '.v5',
        pack.alias + '.policy.json',
        pack.alias + '.receipt.json',
        pack.alias + '.citation.json',
        pack.alias + '.verify.json',
      ]) {
        cpSync(path.join(work, name), path.join(out, name));
      }
    }
    cpSync(composition, path.join(out, 'composition'), { recursive: true });
    save(path.join(out, 'report.json'), report);
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  rmSync(work, { recursive: true, force: true });
}
