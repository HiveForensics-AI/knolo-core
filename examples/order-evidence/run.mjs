// Exercise the repository binaries end-to-end with a new home, files only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mountKnowledgeImageV5 } from '../../packages/core/dist/index.js';
import { analyze, card, decision, subject } from './score.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const bin = (pkg, name) =>
  join(here, '../../packages', pkg, 'bin', name + '.mjs');
const box = bin('box', 'knolo-box');
const cli = bin('cli', 'knolo');
const mcp = bin('mcp', 'knolo-mcp');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert(
  process.argv.length === 2 ||
    (process.argv.length === 3 && process.argv[2] === '--keep'),
  'Usage: node examples/order-evidence/run.mjs [--keep]'
);
const csv = readFileSync(join(here, 'waits.csv'), 'utf8');
const rows = analyze(csv);
const lines = csv.trimEnd().split('\n');
assert.throws(() => analyze(lines.slice(0, -1).join('\n')), /expected 144/);
assert.throws(
  () => analyze([...lines.slice(0, -1), lines[1]].join('\n')),
  /duplicate/
);
const home = mkdtempSync(join(tmpdir(), 'knolo-order-'));
const env = {
  HOME: home,
  USERPROFILE: home,
  TMPDIR: home,
  PATH: process.env.PATH || '',
};
const output = join(home, 'box');
const config = join(output, 'knolo-mcp-shared.json');
// The CLI verifies against the portable copy even when the server uses the rebuild.
const pack = join(here, 'files.v5');
const expectedPin = readJson(join(here, 'pin.json'));

function run(tool, ...args) {
  const result = spawnSync(process.execPath, [tool, ...args], {
    cwd: home,
    env,
    encoding: 'utf8',
    timeout: 30000,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

function build() {
  const sources = join(home, 'cards');
  mkdirSync(sources);
  for (const row of rows) {
    writeFileSync(
      join(sources, `${row.slots}-${row.metric}.txt`),
      card(row) + '\n'
    );
  }
  const boxConfig = join(home, 'config.json');
  writeFileSync(
    boxConfig,
    JSON.stringify({
      output,
      agentId: 'box',
      autoRebuild: false,
      scopes: {
        files: { roots: [sources] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  run(box, 'build', '--config', boxConfig);
  run(
    box,
    'export',
    '--config',
    boxConfig,
    '--out',
    join(home, 'share'),
    '--license',
    'Apache-2.0'
  );
  const share = join(home, 'share');
  assert.deepEqual(readJson(join(share, 'export-report.json')).findings, []);
  const files = readFileSync(join(share, 'files.v5'));
  assert(
    files.equals(readFileSync(pack)),
    'portable image differs from rebuild'
  );
  const image = mountKnowledgeImageV5(files);
  const pin = { sha256: sha(files), stateRoot: image.stateRoot };
  assert.deepEqual(pin, expectedPin);
  console.log('Files pin', JSON.stringify(pin));
  const mounts = readJson(config).mounts;
  assert.deepEqual(
    mounts.map((m) => m.id),
    ['files']
  );
  assert.equal(mounts[0].sha256, pin.sha256);
  assert.equal(mounts[0].stateRoot, pin.stateRoot);
  return image;
}

async function prove(client, row, image) {
  const query = `"${subject(row)}"`;
  const response = await client.callTool({
    name: 'knolo_search',
    arguments: { query, imageIds: ['files'], limit: 1 },
  });
  assert.notEqual(response.isError, true, JSON.stringify(response.content));
  const hits = response.structuredContent.hits;
  assert.equal(hits.length, 1, query);
  assert(hits[0].receiptId);
  const file = join(home, 'share', `${row.slots}-${row.metric}.json`);
  run(
    cli,
    'receipt',
    'export',
    hits[0].receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    file
  );
  const body = verify(file, row, image, hits[0].receiptId);
  console.log('Verified', subject(row), JSON.stringify(decision(row)));
  return body;
}

function verify(file, row, image, receiptId) {
  const query = `"${subject(row)}"`;
  const verified = JSON.parse(
    run(cli, 'receipt', 'verify', file, '--pack', pack)
  );
  const cite = JSON.parse(run(cli, 'receipt', 'cite', file, '--pack', pack));
  assert.equal(verified.ok, true);
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.redactedCaller, true);
  if (receiptId !== undefined) assert.equal(verified.receiptId, receiptId);
  assert.equal(verified.byteSha256, expectedPin.sha256);
  assert.equal(verified.stateRoot, expectedPin.stateRoot);
  assert.equal(verified.decision, 'allow');
  assert.equal(cite.pack.byteSha256, expectedPin.sha256);
  assert.equal(cite.pack.stateRoot, image.stateRoot);
  assert.equal(cite.bundleSha256, 'sha256-' + sha(readFileSync(file)));
  const { receipt } = readJson(file);
  assert.equal(receipt.query, query);
  assert.equal(receipt.returned.length, 1);
  const [span] = receipt.returned;
  const document = image.objects.find((item) => item.id === span.objectId);
  assert(document);
  // Only use bytes covered by this receipt, never adjacent text or a preview.
  assert.equal(span.start, 0);
  assert.equal(span.end, document.bytes.length);
  const body = Buffer.from(document.bytes)
    .subarray(span.start, span.end)
    .toString('utf8');
  assert(body.endsWith('\n\n' + card(row)));
  if (receiptId === undefined) {
    console.log('Verification', JSON.stringify(verified));
    console.log('Citation', JSON.stringify(cite));
  }
  return body;
}

// Accept a claim only for the requested objective and the twelve measured deltas.
function checkAnswer(target, evidence, answer) {
  assert(evidence.endsWith('\n\n' + card(target)), 'different evidence');
  const gains = evidence.match(/\nGains ([-0-9 ]+)\n/);
  assert(gains);
  const delta = gains[1].split(' ').map(Number);
  assert.deepEqual(answer, decision({ ...target, delta }), 'wrong answer');
}

async function main() {
  const image = build();
  const sample = join(here, '4-average.json');
  const example = verify(sample, rows[0], image);
  checkAnswer(rows[0], example, decision(rows[0]));
  const client = new Client({ name: 'knolo-order-evidence', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcp, '--config', config],
    cwd: home,
    env,
  });
  const proofs = [];
  try {
    await client.connect(transport);
    for (const row of rows) proofs.push(await prove(client, row, image));
  } finally {
    await client.close();
  }
  const [average, last, sixteen] = rows;
  const claim = decision(average);
  assert.deepEqual(claim, {
    slots: 4,
    metric: 'average',
    medianMs: 324.3,
    passes: 12,
    changeOrder: true,
  });
  assert.equal(decision(last).medianMs, -11.29);
  // Never round a block up to the gate, even if its displayed value would pass.
  const edge = Array(12).fill(1_600_000);
  assert.equal(decision({ ...average, delta: edge }).changeOrder, true);
  edge[0]--;
  assert.equal(decision({ ...average, delta: edge }).changeOrder, false);
  assert.equal(rows.filter((row) => decision(row).changeOrder).length, 1);
  rows.forEach((row, index) => checkAnswer(row, proofs[index], decision(row)));
  assert.throws(
    () => checkAnswer(last, proofs[0], claim),
    /different evidence/
  );
  assert.throws(
    () => checkAnswer(sixteen, proofs[0], claim),
    /different evidence/
  );
  assert.throws(
    () => checkAnswer(average, proofs[0], { ...claim, medianMs: 706 }),
    /wrong answer/
  );
  console.log(
    'Rejected three unsupported answers while keeping all six valid receipts.'
  );
}

try {
  await main();
  if (process.argv.includes('--keep'))
    console.log('Files and bundles', join(home, 'share'));
} finally {
  if (!process.argv.includes('--keep'))
    rmSync(home, { recursive: true, force: true });
}
