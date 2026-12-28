// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { reconcileQuantity } from './quantity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const evidence = path.join(here, 'evidence');
const packageDir = path.join(here, 'node_modules', '@knolo');
const cli = path.join(packageDir, 'cli', 'bin', 'knolo.mjs');
const box = path.join(packageDir, 'box', 'bin', 'knolo-box.mjs');
const mcp = path.join(packageDir, 'mcp', 'bin', 'knolo-mcp.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(?:KNOLO_|GROK_HOME$)/iu.test(key)));

const examples = {
  casequantity: {
    query: '箱とばら個数の換算',
    source: 'skills/case-quantity-conversion/SKILL.md',
    inputs: [{
      ordered: { quantity: '２箱＋３個', unitsPerCase: 12 },
      received: { quantity: '27個' },
    }],
  },
  packmaster: {
    query: '荷姿変更',
    source: 'skills/units-per-case-master/SKILL.md',
    inputs: [
      {
        ordered: { quantity: '2箱', unitsPerCase: 12 },
        received: { quantity: '2箱', unitsPerCase: 10 },
      },
      {
        ordered: { quantity: '12個' },
        received: { quantity: '1箱' },
      },
    ],
  },
  receivinggap: {
    query: '納品差分',
    source: 'skills/receiving-quantity-difference/SKILL.md',
    inputs: [{
      ordered: { quantity: '12個' },
      received: { quantity: '15個' },
    }],
  },
};

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function run(command, args, expectedStatus = 0) {
  const result = spawnSync(process.execPath, [command, ...args], { cwd: here, env, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, expectedStatus,
    `${path.basename(command)} ${args.slice(0, 2).join(' ')}\n${result.stdout}\n${result.stderr}`);
  return result;
}

function verifyReceipts(directory, image, work) {
  const pin = readJson(path.join(directory, 'pin.json'));
  const bytes = readFileSync(image);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), pin.sha256);
  const receipts = {};
  const session = readJson(path.join(directory, 'mcp-session.json'));
  for (const [id, { query, inputs }] of Object.entries(examples)) {
    const bundle = path.join(directory, `${id}.receipt.json`);
    const { receipt } = readJson(bundle);
    assert.equal(receipt.query, query);
    assert.equal(session[id].query, query);
    assert.equal(session[id].receiptId, receipt.receiptId);
    assert.equal(session[id].objectId, receipt.returned[0].objectId);
    assert.deepEqual(session[id].examples, inputs.map((input) => ({
      input, result: reconcileQuantity(input),
    })));
    const verify = JSON.parse(run(cli, ['receipt', 'verify', bundle, '--pack', image]).stdout);
    assert.equal(verify.ok, true);
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.decision, 'allow');
    assert.equal(verify.byteSha256, pin.sha256);
    assert.equal(verify.stateRoot, pin.stateRoot);

    const cite = JSON.parse(run(cli, ['receipt', 'cite', bundle, '--pack', image]).stdout);
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.equal(cite.pack.byteSha256, pin.sha256);
    assert.equal(cite.pack.stateRoot, pin.stateRoot);
    receipts[id] = { query, verify, cite };
  }

  bytes[bytes.length - 64] ^= 0xff;
  const changed = path.join(work, 'changed.v5');
  writeFileSync(changed, bytes);
  const tamper = run(cli, [
    'receipt', 'verify', path.join(directory, 'casequantity.receipt.json'), '--pack', changed,
  ], 1);
  assert.match(tamper.stderr, /pack byte digest mismatch/iu);
  return { packSha256: pin.sha256, stateRoot: pin.stateRoot, receipts, tamperedImageRejected: true };
}

async function recordMcpSession(config, directory, pin) {
  const child = spawn(process.execPath, [mcp, '--config', config], { cwd: here, env, stdio: 'pipe' });
  const closed = new Promise((resolve) => child.once('close', resolve));
  let diagnostic = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { diagnostic += chunk; });
  child.on('error', (error) => { diagnostic += error.message; });
  child.stdin.on('error', (error) => { diagnostic += error.message; });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const messages = lines[Symbol.asyncIterator]();
  let id = 0;

  function send(message) {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  async function call(method, params) {
    const requestId = ++id;
    send({ id: requestId, method, params });
    for (let item = await messages.next(); !item.done; item = await messages.next()) {
      const line = item.value;
      if (!line.startsWith('{')) continue;
      const reply = JSON.parse(line);
      if (reply.id !== requestId) continue;
      assert.equal(reply.error, undefined, JSON.stringify(reply.error));
      return reply.result;
    }
    throw new Error(`MCP 応答を取得できませんでした (${method})\n${diagnostic}`);
  }

  async function tool(name, args) {
    const result = await call('tools/call', { name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result));
    return result.structuredContent;
  }

  try {
    const initialized = await call('initialize', {
      protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'case-quantity-replay', version: '1.0.0' },
    });
    assert.equal(initialized.serverInfo.name, 'knolo');
    send({ method: 'notifications/initialized' });

    const session = {};
    for (const [id, { query, source, inputs }] of Object.entries(examples)) {
      const searched = await tool('knolo_search', { query, imageIds: ['skills'] });
      assert.equal(searched.hits.length, 1, `検索結果の件数が一致しません (${query})`);
      const [{ imageId, objectId, stateRoot, excerpt, receiptId }] = searched.hits;
      assert.equal(stateRoot, pin.stateRoot);
      const note = await tool('knolo_get', { imageId, objectId, stateRoot });
      assert.ok(note.content.startsWith(`source: ${source}\n`), `別のノートを取得しました (${query})`);
      assert.equal(searched.receipts[0].receiptId, receiptId);
      run(cli, ['receipt', 'export', receiptId, '--config', config, '--redact',
        '--out', path.join(directory, `${id}.receipt.json`)]);
      session[id] = { query, receiptId, objectId, excerpt, examples: inputs.map((input) => ({
        input, result: reconcileQuantity(input),
      })) };
    }

    const verified = await tool('knolo_verify', { imageId: 'skills' });
    assert.equal(verified.results[0].valid, true);
    assert.equal(verified.results[0].byteSha256, pin.sha256);
    assert.equal(verified.results[0].stateRoot, pin.stateRoot);
    const status = await tool('knolo_status', {});
    assert.equal(status.mounts[0].stateRoot, pin.stateRoot);
    session.knolo_verify = verified.results[0];
    writeJson(path.join(directory, 'mcp-session.json'), session);
  } finally {
    lines.close();
    child.kill();
    await closed;
  }
}

async function rebuild(work) {
  const directory = path.join(work, 'export');
  const output = path.join(work, 'box');
  const boxConfig = path.join(work, 'box.config.json');
  writeJson(boxConfig, {
    output,
    grokHome: work,
    agents: ['box'],
    scopes: {
      files: { roots: [] },
      skills: { roots: [path.join(here, 'skills')] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  });
  run(box, ['build', '--config', boxConfig]);
  const report = JSON.parse(run(box, [
    'export', '--config', boxConfig, '--out', directory, '--license', 'Apache-2.0',
  ]).stdout);
  assert.equal(report.ok, true);
  assert.deepEqual(report.images.map(({ scope }) => scope), ['skills']);

  const { sha256, stateRoot } = readJson(path.join(output, 'pins.json')).scopes.skills;
  const pin = { scope: 'skills', sha256, stateRoot, license: 'Apache-2.0' };
  assert.deepEqual(pin, readJson(path.join(evidence, 'pin.json')));
  const image = path.join(directory, 'skills.v5');
  writeJson(path.join(directory, 'pin.json'), pin);
  const policy = path.join(directory, 'policy.json');
  cpSync(path.join(output, 'policy.json'), policy);
  run(cli, ['verify', image]);

  const mcpConfig = path.join(work, 'knolo-mcp.json');
  run(cli, ['mount', 'add', `sha256:${sha256}`, '--path', image, '--policy', policy, '--config', mcpConfig,
    '--id', 'skills', '--agent', 'case-quantity-receiver', '--audit-dir', path.join(work, 'audit')]);
  await recordMcpSession(mcpConfig, directory, pin);
  return verifyReceipts(directory, image, work);
}

const work = mkdtempSync(path.join(tmpdir(), 'knolo-case-quantity-'));
try {
  let verification;
  if (process.argv.includes('--check')) {
    const image = path.join(work, 'skills.v5');
    const base64 = readFileSync(path.join(evidence, 'skills.v5.base64'), 'utf8');
    writeFileSync(image, Buffer.from(base64, 'base64'));
    verification = verifyReceipts(evidence, image, work);
    assert.deepEqual(verification, readJson(path.join(evidence, 'verification.json')));
  } else {
    verification = await rebuild(work);
  }
  console.log(JSON.stringify({
    ok: true,
    sha256: verification.packSha256,
    stateRoot: verification.stateRoot,
    receipts: Object.keys(verification.receipts),
    tamperedImageRejected: verification.tamperedImageRejected,
  }));
} finally {
  rmSync(work, { recursive: true, force: true });
}
