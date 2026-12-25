#!/usr/bin/env node
// Apache-2.0. Build, export, mount and query the wareki pack, then export,
// verify and cite portable receipts. Offline: no registry, no model call.
//   node replay.mjs           rebuild in a temporary directory and compare pins
//   node replay.mjs --check   verify and cite the shipped receipts only
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const entries = {
  knolo: ['cli', 'knolo.mjs'],
  'knolo-box': ['box', 'knolo-box.mjs'],
  'knolo-mcp': ['mcp', 'knolo-mcp.mjs'],
};
const bin = (name) => {
  const [pkg, filename] = entries[name];
  return path.join(here, 'node_modules', '@knolo', pkg, 'bin', filename);
};
const shipped = path.join(here, 'evidence');
const pin = JSON.parse(readFileSync(path.join(shipped, 'pin.json'), 'utf8'));
const QUERIES = {
  eraboundary: 'eraboundary Heisei Reiwa first day',
  gannenoverlap: 'gannenoverlap shared year 1989',
  inputpitfall: 'inputpitfall lunisolar Meiji 6',
};

function run(cmd, args, env = process.env, allowFail = false) {
  const r = spawnSync(process.execPath, [cmd, ...args], { cwd: here, env, encoding: 'utf8' });
  if (r.error) throw r.error;
  if (!allowFail && r.status !== 0) throw new Error(`${path.basename(cmd)} ${args.join(' ')} failed\n${r.stdout}\n${r.stderr}`);
  return r;
}

function verifyAndCite(evidence, image) {
  const out = { packSha256: null, stateRoot: null, receipts: {} };
  const session = JSON.parse(readFileSync(path.join(evidence, 'mcp-session.json'), 'utf8'));
  for (const name of Object.keys(QUERIES)) {
    const bundle = path.join(evidence, `${name}.receipt.json`);
    const { receipt } = JSON.parse(readFileSync(bundle, 'utf8'));
    assert.equal(receipt.query, QUERIES[name]);
    assert.equal(session[name].query, receipt.query);
    assert.equal(session[name].receiptId, receipt.receiptId);
    assert.equal(session[name].objectId, receipt.returned[0].objectId);
    const verify = JSON.parse(run(bin('knolo'), ['receipt', 'verify', bundle, '--pack', image]).stdout);
    assert.equal(verify.ok, true, name);
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.decision, 'allow');
    assert.equal(verify.byteSha256, pin.sha256);
    assert.equal(verify.stateRoot, pin.stateRoot);
    const cite = JSON.parse(run(bin('knolo'), ['receipt', 'cite', bundle, '--pack', image]).stdout);
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.equal(cite.pack.byteSha256, pin.sha256);
    assert.equal(cite.pack.stateRoot, pin.stateRoot);
    out.packSha256 = verify.byteSha256;
    out.stateRoot = verify.stateRoot;
    out.receipts[name] = { query: QUERIES[name], verify, cite };
  }
  // A changed image byte must be rejected.
  const tmp = mkdtempSync(path.join(tmpdir(), 'wareki-tamper-'));
  try {
    const bytes = readFileSync(image);
    bytes[bytes.length - 64] ^= 0xff;
    const bad = path.join(tmp, 'skills.v5');
    writeFileSync(bad, bytes);
    const r = run(bin('knolo'), ['receipt', 'verify', path.join(evidence, 'eraboundary.receipt.json'), '--pack', bad], process.env, true);
    assert.equal(r.status, 1, 'tampered image must fail');
    assert.match(r.stderr, /pack byte digest mismatch/i);
    out.tamperedImageRejected = true;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return out;
}

function mcpSession(config, env) {
  const child = spawn(process.execPath, [bin('knolo-mcp'), '--config', config], { cwd: here, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const waiting = new Map();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.startsWith('{')) continue;
      const msg = JSON.parse(line);
      waiting.get(msg.id)?.(msg);
      waiting.delete(msg.id);
    }
  });
  let id = 0;
  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const myId = ++id;
      const timer = setTimeout(() => reject(new Error(`timeout on ${method}`)), 60000);
      waiting.set(myId, (m) => (clearTimeout(timer), resolve(m)));
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: myId, method, params }) + '\n');
    });
  const notify = (method) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n');
  return { child, call, notify };
}

async function rebuild(work) {
  const evidence = path.join(work, 'export');
  const image = path.join(evidence, 'skills.v5');
  const env = { ...process.env, HOME: work };
  if (process.platform === 'win32') env.USERPROFILE = work;
  for (const k of Object.keys(env)) if (k.startsWith('KNOLO_') || k === 'GROK_HOME') delete env[k];
  mkdirSync(path.join(work, 'managed'));
  mkdirSync(evidence);
  const config = path.join(work, 'box.config.json');
  run(bin('knolo-box'), ['init', '--config', config, '--skills', path.join(here, 'skills'), '--managed-skills', path.join(work, 'managed'), '--agent', 'wareki-publisher'], env);
  run(bin('knolo-box'), ['build', '--config', config], env);
  const report = JSON.parse(run(bin('knolo-box'), ['export', '--config', config, '--out', path.join(work, 'export'), '--license', 'Apache-2.0'], env).stdout);
  assert.equal(report.ok, true);
  assert.deepEqual(report.images.map((i) => i.scope), ['skills']);
  copyFileSync(path.join(work, '.knolo', 'box', 'policy.json'), path.join(evidence, 'policy.json'));
  const pins = JSON.parse(readFileSync(path.join(work, '.knolo', 'box', 'pins.json'), 'utf8')).scopes.skills;
  assert.equal(pins.sha256, pin.sha256);
  assert.equal(pins.stateRoot, pin.stateRoot);
  run(bin('knolo'), ['verify', image], env);

  const audit = path.join(work, 'audit');
  const mcpConfig = path.join(work, 'knolo-mcp.json');
  run(bin('knolo'), ['mount', 'add', `sha256:${pins.sha256}`, '--path', image, '--policy', path.join(evidence, 'policy.json'), '--config', mcpConfig, '--id', 'skills', '--agent', 'wareki-receiver', '--audit-dir', audit], env);

  const s = mcpSession(mcpConfig, env);
  const transcript = {};
  try {
    const init = await s.call('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'wareki-replay', version: '1.0.0' } });
    assert.equal(init.result.serverInfo.name, 'knolo');
    s.notify('notifications/initialized');
    for (const [name, query] of Object.entries(QUERIES)) {
      const searched = await s.call('tools/call', { name: 'knolo_search', arguments: { query, imageIds: ['skills'] } });
      assert.notEqual(searched.result.isError, true, JSON.stringify(searched.result));
      const hit = searched.result.structuredContent.hits[0];
      assert.ok(hit, `no hit for ${query}`);
      const got = await s.call('tools/call', { name: 'knolo_get', arguments: { imageId: hit.imageId, objectId: hit.objectId, stateRoot: hit.stateRoot } });
      assert.notEqual(got.result.isError, true);
      assert.match(got.result.structuredContent.content, new RegExp(name));
      const receiptId = searched.result.structuredContent.receipts[0].receiptId;
      run(bin('knolo'), ['receipt', 'export', receiptId, '--config', mcpConfig, '--redact', '--out', path.join(evidence, `${name}.receipt.json`)], env);
      transcript[name] = { query, receiptId, objectId: hit.objectId, excerpt: hit.excerpt };
    }
    const verified = await s.call('tools/call', { name: 'knolo_verify', arguments: { imageId: 'skills' } });
    assert.equal(verified.result.structuredContent.results[0].valid, true);
    const status = await s.call('tools/call', { name: 'knolo_status', arguments: {} });
    assert.equal(status.result.structuredContent.mounts[0].stateRoot, pins.stateRoot);
    transcript.knolo_verify = verified.result.structuredContent.results[0];
  } finally {
    s.child.kill('SIGTERM');
  }
  writeFileSync(path.join(evidence, 'mcp-session.json'), JSON.stringify(transcript, null, 2) + '\n');
  return verifyAndCite(evidence, image);
}

const work = mkdtempSync(path.join(tmpdir(), 'wareki-pack-'));
try {
  let result;
  if (process.argv.includes('--check')) {
    const image = path.join(work, 'skills.v5');
    const b64 = readFileSync(path.join(shipped, 'skills.v5.base64'), 'utf8');
    writeFileSync(image, Buffer.from(b64, 'base64'));
    result = verifyAndCite(shipped, image);
    assert.deepEqual(result, JSON.parse(readFileSync(path.join(shipped, 'verification.json'), 'utf8')));
  } else {
    result = await rebuild(work);
  }
  console.log(JSON.stringify({ ok: true, sha256: pin.sha256, stateRoot: pin.stateRoot, receipts: Object.keys(result.receipts), tamperedImageRejected: result.tamperedImageRejected }));
} finally {
  rmSync(work, { recursive: true, force: true });
}
