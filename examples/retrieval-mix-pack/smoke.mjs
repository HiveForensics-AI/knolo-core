import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  copyFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { openKnoloMcp } from '../../packages/mcp/dist/index.js';
import { rates } from './metrics.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const box = path.resolve(here, '../../packages/box/bin/knolo-box.mjs');
const cli = path.resolve(here, '../../packages/cli/bin/knolo.mjs');
const proof = path.join(here, 'proof');
const output = process.argv[2];
if (process.argv.length > 3)
  throw new Error('Usage: node smoke.mjs [new-directory]');
const expected = JSON.parse(
  readFileSync(path.join(proof, 'reports.json'), 'utf8')
);
const home = mkdtempSync(path.join(tmpdir(), 'knolo-mix-'));
const shared = path.join(home, 'shared');
const image = path.join(shared, 'skills.v5');
const config = path.join(home, 'mount.json');
const agentId = 'mix-review';
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const digest = (file) =>
  createHash('sha256').update(readFileSync(file)).digest('hex');

function run(bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd: home,
    encoding: 'utf8',
    timeout: 30000,
    stdio: 'pipe',
    env: {
      HOME: home,
      USERPROFILE: home,
      SystemRoot: process.env.SystemRoot,
      PATH: process.env.PATH,
    },
  });
}

function build() {
  const configPath = path.join(home, 'box.json');
  const managed = path.join(home, 'managed');
  mkdirSync(managed);
  run(
    box,
    'init',
    '--config',
    configPath,
    '--skills',
    path.join(here, 'skills'),
    '--managed-skills',
    managed
  );
  run(box, 'build', '--config', configPath);
  run(
    box,
    'export',
    '--config',
    configPath,
    '--scope',
    'skills',
    '--out',
    shared,
    '--license',
    'Apache-2.0'
  );
  const boxDir = path.join(home, '.knolo', 'box');
  const { sha256, stateRoot } = json(path.join(boxDir, 'pins.json')).scopes
    .skills;
  assert.equal(digest(image), sha256);
  const auditDir = path.join(home, 'audit');
  mkdirSync(auditDir);
  writeFileSync(
    config,
    JSON.stringify({
      agentId,
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: image,
          sha256,
          stateRoot,
          policyPath: path.join(boxDir, 'policy.json'),
          agents: [agentId],
          principal: 'box:reader',
        },
      ],
    })
  );
  const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
  assert.ok(
    readme.includes(sha256) && readme.includes(stateRoot),
    'Document both image pins'
  );
  return { sha256, stateRoot };
}

function replay(bundle, pin) {
  const report = JSON.parse(
    run(cli, 'receipt', 'verify', bundle, '--pack', image)
  );
  assert.equal(report.ok, true);
  assert.equal(report.redactedCaller, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.byteSha256, pin.sha256);
  assert.equal(report.stateRoot, pin.stateRoot);
  const cite = JSON.parse(run(cli, 'receipt', 'cite', bundle, '--pack', image));
  assert.equal(cite.bundleSha256, 'sha256-' + digest(bundle));
  assert.equal(cite.pack.stateRoot, pin.stateRoot);
  assert.equal(cite.pack.byteSha256, pin.sha256);
  return { report, cite };
}

async function retrieve(client, index, pin) {
  async function call(name, args) {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, JSON.stringify(result));
    return result.structuredContent;
  }
  const query = index + ' paraphrase queries';
  const result = await call('knolo_search', { query, limit: 3 });
  const { hits, receipts } = result;
  assert.equal(hits.length, 1, query);
  assert.equal(hits[0].match, 'all');
  const { imageId, objectId, stateRoot } = hits[0];
  assert.equal(stateRoot, pin.stateRoot);
  const { content } = await call('knolo_get', { imageId, objectId, stateRoot });
  const file = index.toLowerCase() + '.receipt.json';
  const fresh = path.join(home, file);
  run(
    cli,
    'receipt',
    'export',
    receipts[0].receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    fresh
  );
  // A live export gets a new receipt ID. Compare its query and hits, not
  // its file hash, against a separately replayed, redistributable bundle.
  const sample = path.join(proof, file);
  const { report, cite } = replay(sample, pin);
  replay(fresh, pin);
  for (const bundle of [fresh, sample]) {
    const { receipt } = json(bundle);
    assert.equal(receipt.query, query);
    assert.deepEqual(receipt.queryResult.hits, [{ objectId, kind: 'chunk' }]);
  }
  assert.deepEqual({ report, cite }, expected[index]);
  console.log(index, report.integrity, cite.bundleSha256);
  return rates(content, index);
}

const client = new Client({ name: 'workload-comparison', version: '1.0.0' });
try {
  const pin = build();
  const { server } = await openKnoloMcp(config);
  const [left, right] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(left), server.connect(right)]);
  const juniper = await retrieve(client, 'Juniper', pin);
  const linden = await retrieve(client, 'Linden', pin);
  assert.deepEqual(juniper, {
    index: 'Juniper',
    exact: 0.9,
    paraphrase: 0.6,
    observed: 0.63,
    standardized: 0.75,
  });
  assert.deepEqual(linden, {
    index: 'Linden',
    exact: 0.8,
    paraphrase: 0.5,
    observed: 0.77,
    standardized: 0.65,
  });
  console.table([juniper, linden]);
  if (output) {
    // Only publish the image and read policy. A new directory prevents
    // overwriting an earlier export or including any local audit records.
    mkdirSync(output);
    copyFileSync(image, path.join(output, 'skills.v5'));
    copyFileSync(
      path.join(home, '.knolo', 'box', 'policy.json'),
      path.join(output, 'policy.json')
    );
  }
} finally {
  try {
    await client.close();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
