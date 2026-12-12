import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { certificate, certify, baseline } from './check-circuit.mjs';
import { auditRequest } from './host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)),
  repo = path.resolve(here, '../..');
function option(name) {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
const runtime = option('--runtime');
function binary(pkg, file) {
  return runtime
    ? path.resolve(runtime, 'node_modules/@knolo', pkg, file)
    : path.join(repo, 'packages', pkg, file);
}
const cli = binary('cli', 'bin/knolo.mjs'),
  mcp = binary('mcp', 'bin/knolo-mcp.mjs');
const { buildBox, exportBox } = await import(
  pathToFileURL(binary('box', 'dist/index.js'))
);
const scratch = mkdtempSync(path.join(tmpdir(), 'knolo-finite-field-'));
const out = path.resolve(option('--out') || path.join(scratch, 'evidence'));
mkdirSync(out, { recursive: true });
function save(name, data) {
  writeFileSync(path.join(out, name), JSON.stringify(data, null, 2) + '\n');
}
function command(args, expectSuccess = true) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: scratch,
    encoding: 'utf8',
    timeout: 30000,
  });
  if (result.error) throw result.error;
  if (expectSuccess)
    assert.equal(result.status, 0, result.stderr || result.stdout);
  else assert.notEqual(result.status, 0, 'bad artifact accepted');
  return { exit: result.status, stdout: result.stdout, stderr: result.stderr };
}
function parsed(result) {
  return JSON.parse(result.stdout);
}
let child, rl;
const pending = new Map();
let nextId = 1,
  stderr = '';
function request(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('MCP timeout ' + method + ' ' + stderr));
    }, 20000);
    pending.set(id, {
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'
    );
  });
}
async function tool(name, args = {}) {
  const r = await request('tools/call', { name, arguments: args });
  assert.ok(!r.isError, JSON.stringify(r));
  return (
    r.structuredContent ||
    JSON.parse(r.content.find((c) => c.type === 'text').text)
  );
}
try {
  const box = {
    output: path.join(scratch, 'build'),
    grokHome: path.join(scratch, 'empty'),
    agents: ['audit'],
    agentId: 'audit',
    autoRebuild: false,
    scopes: {
      skills: { roots: [] },
      files: { roots: [path.join(here, 'notes')] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  const pins = await buildBox(box, new Date('2026-12-12T00:00:00Z'));
  const exported = await exportBox({
    config: box,
    out: out,
    license: 'Apache-2.0',
    scopes: ['files'],
  });
  assert.equal(exported.ok, true, JSON.stringify(exported));
  assert.deepEqual(exported.findings, []);
  save(
    'export.json',
    exported.images.map(({ path: ignored, ...rest }) => rest)
  );
  const image = path.join(out, 'files.v5'),
    policy = path.join(scratch, 'build', 'policy.json');
  const pin = pins.scopes.files;
  assert.ok(pin);
  const config = {
    agentId: 'audit',
    auditDir: path.join(scratch, 'audit'),
    mounts: [
      {
        id: 'audit',
        path: image,
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath: policy,
        agents: ['audit'],
        principal: 'box:reader',
      },
    ],
  };
  const configFile = path.join(scratch, 'mcp.json');
  writeFileSync(configFile, JSON.stringify(config));
  child = spawn(process.execPath, [mcp, '--config', configFile], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stderr.on('data', (b) => (stderr += b));
  child.on('error', (e) => {
    for (const p of pending.values()) p.reject(e);
    pending.clear();
  });
  child.on('exit', () => {
    for (const p of pending.values())
      p.reject(new Error('MCP exited ' + stderr));
    pending.clear();
  });
  rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    const p = pending.get(msg.id);
    if (p) {
      pending.delete(msg.id);
      msg.error
        ? p.reject(new Error(JSON.stringify(msg.error)))
        : p.resolve(msg.result);
    }
  });
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'finite-field-audit', version: '1.0.0' },
  });
  child.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) +
      '\n'
  );
  const tools = await request('tools/list');
  for (const name of [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ])
    assert.ok(tools.tools.some((t) => t.name === name));
  const status = await tool('knolo_status'),
    imageCheck = await tool('knolo_verify', { imageId: 'audit' });
  assert.equal(imageCheck.results[0].valid, true);
  const topics = new Set(),
    retrieval = [],
    receipts = [],
    notes = [];
  for (const topic of [
    'representation',
    'accumulator',
    'phase',
    'counts',
    'evidence',
  ]) {
    const search = await tool('knolo_search', { query: topic, limit: 10 });
    const hits = search.hits.filter((h) => h.match === 'all');
    assert.ok(hits.length, 'no complete hit ' + topic);
    let matched = false;
    for (const hit of hits) {
      const got = await tool('knolo_get', {
        imageId: hit.imageId,
        objectId: hit.objectId,
        stateRoot: hit.stateRoot,
      });
      if (got.content.includes('Audit topic: ' + topic + '.')) {
        topics.add(topic);
        notes.push(got.content);
        matched = true;
        break;
      }
    }
    assert.ok(matched, 'required note missing ' + topic);
    const receipt = search.receipts[0].receiptId,
      bundle = path.join(out, topic + '.receipt.json');
    const exportedReceipt = command([
      'receipt',
      'export',
      receipt,
      '--config',
      configFile,
      '--out',
      bundle,
      '--redact',
    ]);
    const verify = parsed(
      command(['receipt', 'verify', bundle, '--pack', image])
    );
    assert.equal(verify.ok, true);
    const cite = parsed(command(['receipt', 'cite', bundle, '--pack', image]));
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    receipts.push({ topic, verify, cite });
    retrieval.push({
      topic,
      completeHits: hits.length,
      matchedRequiredNote: matched,
      exportExit: exportedReceipt.exit,
    });
  }
  save('receipt-output.json', receipts);
  const identity = certify(certificate),
    old = baseline(certificate);
  const certificateSha256 = createHash('sha256')
    .update(readFileSync(path.join(here, 'circuit.json')))
    .digest('hex');
  const bytes = readFileSync(path.join(here, 'circuit.json'));
  const verified = receipts.map((r) => r.verify),
    auditSpec = { degree: 12, modulus: 0x1053 };
  const accepted = auditRequest(auditSpec, notes, certificate, bytes, verified);
  assert.equal(accepted.decision, 'CERTIFIED_COMPONENT');
  const decisions = {
    wrongModulus: auditRequest(
      { ...auditSpec, modulus: 0x1009 },
      notes,
      certificate,
      bytes,
      verified
    ),
    missingTopics: auditRequest(
      auditSpec,
      notes.slice(0, 1),
      certificate,
      bytes,
      verified
    ),
    invalidCircuit: auditRequest(
      auditSpec,
      notes,
      { ...certificate, gates: [] },
      bytes,
      verified
    ),
    unboundCertificate: auditRequest(
      auditSpec,
      notes,
      certificate,
      Buffer.from(JSON.stringify(certificate)),
      verified
    ),
    missingReceipts: auditRequest(
      auditSpec,
      notes,
      certificate,
      bytes,
      verified.slice(1)
    ),
    accepted,
  };
  for (const [key, value] of Object.entries(decisions))
    if (key !== 'accepted') assert.equal(value.decision, 'ABSTAIN', key);
  save('host-decisions.json', decisions);
  const changed = Buffer.from(readFileSync(image));
  changed[changed.length - 1] ^= 1;
  const badImage = path.join(scratch, 'corrupted.v5');
  writeFileSync(badImage, changed);
  const corruption = command(
    [
      'receipt',
      'verify',
      path.join(out, 'representation.receipt.json'),
      '--pack',
      badImage,
    ],
    false
  );
  save('corruption-rejection.json', corruption);
  const badReceipt = JSON.parse(
    readFileSync(path.join(out, 'representation.receipt.json'))
  );
  badReceipt.pack.byteSha256 = '0'.repeat(64);
  const badBundle = path.join(scratch, 'bad.receipt.json');
  writeFileSync(badBundle, JSON.stringify(badReceipt));
  const wrongPin = command(
    ['receipt', 'verify', badBundle, '--pack', image],
    false
  );
  save('wrong-pin-rejection.json', wrongPin);
  const result = {
    ok: true,
    iteration: 3,
    license: 'Apache-2.0',
    modelCalled: false,
    networkDuringReplay: false,
    node: process.version,
    pin: { sha256: pin.sha256, stateRoot: pin.stateRoot },
    certificateSha256,
    baseline: old,
    candidate: identity,
    retrieval,
    tests: {
      topicsRetrieved: topics.size,
      receiptsVerified: receipts.length,
      citationsEmitted: receipts.length,
      byteCorruptionRejected: corruption.exit !== 0,
      wrongPinRejected: wrongPin.exit !== 0,
      certificateBoundToPinnedNote: true,
      hostAbstentionCases: 5,
      validReceiptWrongModulus: 'ABSTAIN',
      validReceiptMissingTopics: 'ABSTAIN',
      validReceiptInvalidCircuit: 'ABSTAIN',
    },
    decision: 'CERTIFIED_COMPONENT',
    scope:
      'attached phase-free multiply-accumulate component, not a full benchmark or optimality claim',
  };
  save('results.json', result);
  console.log(JSON.stringify(result, null, 2));
} finally {
  rl?.close();
  if (child) {
    child.stdin.end();
    child.kill();
    await new Promise((resolve) =>
      child.exitCode !== null ? resolve() : child.once('exit', resolve)
    );
  }
  rmSync(scratch, { recursive: true, force: true });
}
