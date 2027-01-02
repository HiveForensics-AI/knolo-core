// From a built checkout: node examples/node-io-triage/smoke.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBox, exportBox } from '@knolo/box';
import { openKnoloMcp } from '@knolo/mcp';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { cases } from './cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '../../packages/cli/bin/knolo.mjs');
const root = await mkdtemp(path.join(tmpdir(), 'knolo-io-'));
const dest = path.join(root, 'export');
const image = path.join(dest, 'files.v5');
const config = path.join(root, 'receiver.json');

function knolo(...args) {
  return execFileSync(process.execPath, [cli, ...args], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 20000,
    env: { HOME: root, USERPROFILE: root, SystemRoot: process.env.SystemRoot },
  });
}

async function publish() {
  // Stage only these four files. Neighbouring drafts never enter the image.
  const notes = path.join(root, 'notes');
  await mkdir(notes);
  for (const name of ['watch', 'reads', 'burst', 'retry']) {
    const file = name + '.md';
    await copyFile(path.join(here, 'notes', file), path.join(notes, file));
  }
  const box = {
    output: path.join(root, 'box'),
    grokHome: root,
    agents: ['receiver'],
    agentId: 'receiver',
    scopes: {
      files: { roots: [notes] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  const pins = await buildBox(box);
  assert.deepEqual(pins.skipped, []);
  assert.deepEqual(Object.keys(pins.scopes), ['files']);
  const { sha256, stateRoot } = pins.scopes.files;
  const report = await exportBox({
    config: box,
    out: dest,
    license: 'Apache-2.0',
    scopes: ['files'],
  });
  assert.equal(report.ok, true);
  assert.deepEqual(report.findings, []);
  assert.deepEqual(report.overrides, []);
  assert.equal(report.images[0].chunks, 4);
  const policy = path.join(dest, 'policy.json');
  await copyFile(path.join(box.output, 'policy.json'), policy);
  knolo(
    'mount',
    'add',
    'sha256:' + sha256,
    '--path',
    image,
    '--policy',
    policy,
    '--config',
    config,
    '--agent',
    'receiver',
    '--id',
    'files',
    '--audit-dir',
    path.join(root, 'audit')
  );
  const pin = { byteSha256: sha256, stateRoot };
  await checkProof(box, pin);
  return pin;
}

// A saved receipt should verify against the fresh build. Change only an
// unrelated note in the scratch directory, rebuild a second valid image,
// and check that it is no longer an acceptable substitute.
async function checkProof(box, pin) {
  const proof = path.join(here, 'proof');
  const readProof = async (name) =>
    JSON.parse(await readFile(path.join(proof, name), 'utf8'));
  const receipt = path.join(proof, 'retry.receipt.json');
  assert.deepEqual(
    await readFile(image),
    await readFile(path.join(proof, 'files.v5'))
  );
  assert.deepEqual(
    await readFile(path.join(dest, 'policy.json')),
    await readFile(path.join(proof, 'policy.json'))
  );
  for (const action of ['verify', 'cite']) {
    const result = JSON.parse(
      knolo('receipt', action, receipt, '--pack', image)
    );
    assert.deepEqual(result, await readProof('retry.' + action + '.json'));
  }
  await writeFile(
    path.join(root, 'notes', 'watch.md'),
    '# Revised watcher notes\n'
  );
  const other = await buildBox(box);
  assert.notEqual(other.scopes.files.stateRoot, pin.stateRoot);
  const candidate = path.join(box.output, 'files.v5');
  assert.equal(
    JSON.parse(knolo('verify', candidate)).stateRoot,
    other.scopes.files.stateRoot
  );
  for (const action of ['verify', 'cite']) {
    assert.throws(
      () => knolo('receipt', action, receipt, '--pack', candidate),
      (error) => {
        assert.equal(error.status, 1);
        assert.equal(error.stdout, '');
        assert.match(error.stderr, /pack byte digest mismatch/i);
        return true;
      }
    );
  }
}

async function replay(query, expected, pin, call) {
  const { hits, receipts } = await call('knolo_search', { query, limit: 1 });
  assert.equal(hits.length, 1);
  const { imageId, objectId, stateRoot } = hits[0];
  assert.equal(imageId, 'files');
  assert.equal(stateRoot, pin.stateRoot);
  const { content } = await call('knolo_get', { imageId, objectId, stateRoot });
  assert.equal(content.split('\n')[0], 'source: notes/' + expected + '.md');
  const bundle = path.join(dest, expected + '.receipt.json');
  knolo(
    'receipt',
    'export',
    receipts[0].receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  const raw = await readFile(bundle, 'utf8');
  assert.ok(!raw.includes('private-fixture'));
  const receipt = JSON.parse(raw).receipt;
  assert.equal(receipt.query, query);
  assert.equal(receipt.returned.length, 1);
  assert.equal(receipt.returned[0].objectId, objectId);
  const verify = JSON.parse(
    knolo('receipt', 'verify', bundle, '--pack', image)
  );
  const cite = JSON.parse(knolo('receipt', 'cite', bundle, '--pack', image));
  assert.equal(verify.ok, true);
  assert.equal(verify.byteSha256, pin.byteSha256);
  assert.equal(verify.stateRoot, pin.stateRoot);
  assert.equal(verify.decision, 'allow');
  assert.equal(verify.integrity, 'record-and-replay');
  assert.equal(verify.redactedCaller, true);
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  assert.deepEqual(cite.pack, pin);
  console.log(expected, query, verify.integrity, verify.decision, cite.version);
}

try {
  const pin = await publish();
  console.log('Verified the saved receipt and rejected a revised pack', pin);
  const { server } = await openKnoloMcp(config);
  const client = new Client({ name: 'node-io-triage', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  async function call(name, args) {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    return result.structuredContent;
  }
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const verified = await call('knolo_verify', {});
    assert.equal(verified.results[0].valid, true);
    for (const [report, expected] of await cases(root)) {
      assert.equal(report.questions.length, expected.length);
      for (const [i, query] of report.questions.entries()) {
        await replay(query, expected[i], pin, call);
      }
    }
  } finally {
    await client.close();
    await server.close();
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
