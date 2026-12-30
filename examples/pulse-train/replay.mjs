// Rebuild from the five guide sections, then check a real local MCP exchange.
// --record <new directory> is only for refreshing the public example files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { capture } from './capture.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(here, '../..');
const bin = (pkg, name) => join(repo, 'packages', pkg, 'bin', name + '.mjs');
const box = bin('box', 'knolo-box');
const cli = bin('cli', 'knolo');
const queries = [
  'silent trace phase lock',
  'short record phase walk',
  'merged highs narrow gap',
  'faster clock fewer pulses',
  'separate every pulse margin',
];
const [flag, destination, ...extra] = process.argv.slice(2);
if (
  flag !== undefined &&
  (flag !== '--record' || !destination || extra.length)
) {
  throw new Error('Usage: node replay.mjs [--record NEW_DIRECTORY]');
}

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const guide = readFileSync(join(here, 'guide.md'), 'utf8').replaceAll(
  '\r\n',
  '\n'
);
const cards = guide.trim().split(/\n+(?=# )/u);
assert.equal(cards.length, queries.length);

const home = mkdtempSync(join(tmpdir(), 'knolo-pulses-'));
const env = { HOME: home, USERPROFILE: home, GROK_HOME: join(home, 'grok') };
for (const key of ['SystemRoot', 'PATH', 'TMP', 'TEMP', 'TMPDIR']) {
  if (process.env[key]) env[key] = process.env[key];
}
const run = (command, ...args) =>
  execFileSync(process.execPath, [command, ...args], {
    env,
    cwd: home,
    encoding: 'utf8',
    timeout: 30_000,
    windowsHide: true,
  });
const image = join(home, 'public', 'skills.v5');
const config = join(home, 'mcp.json');
const policy = join(home, '.knolo', 'box', 'policy.json');

function build() {
  const input = join(home, 'skills');
  const managed = join(home, 'managed');
  const options = ['--config', join(home, 'box.json')];
  mkdirSync(join(input, 'pulse-train'), { recursive: true });
  mkdirSync(managed);
  writeFileSync(join(input, 'pulse-train', 'SKILL.md'), guide);
  run(
    box,
    'init',
    ...options,
    '--skills',
    input,
    '--managed-skills',
    managed,
    '--agent',
    'publisher'
  );
  run(box, 'build', ...options);
  run(
    box,
    'export',
    ...options,
    '--out',
    join(home, 'public'),
    '--license',
    'Apache-2.0'
  );
  const report = read(join(home, 'public', 'export-report.json'));
  assert.ok(report.ok && !report.findings.length && !report.overrides.length);
  assert.equal(report.images.length, 1);
  const { scope, sha256, stateRoot, chunks } = report.images[0];
  assert.equal(scope, 'skills');
  assert.equal(chunks, cards.length);
  const agentId = 'pulse-reader';
  const auditDir = join(home, 'audit');
  mkdirSync(auditDir);
  write(config, {
    agentId,
    auditDir,
    mounts: [
      {
        id: 'pulse-train',
        path: image,
        sha256,
        stateRoot,
        policyPath: policy,
        agents: [agentId],
        principal: 'box:reader',
      },
    ],
  });
  return { byteSha256: sha256, stateRoot };
}

// Never execute a retrieved command. Only five integers cross into capture().
function checkExamples(card) {
  const examples = [
    ...card.matchAll(
      /`node capture\.mjs (\d+ \d+ \d+ \d+ \d+)` → (\d+) pulses seen, (\d+) high runs?\./gu
    ),
  ];
  assert.ok(examples.length);
  assert.equal(examples.length, card.split('node capture.mjs').length - 1);
  for (const [, args, seen, runs] of examples) {
    const result = capture(...args.split(' ').map(Number));
    assert.deepEqual(
      [result.seen, result.runs],
      [Number(seen), Number(runs)],
      args
    );
  }
  return examples.length;
}

async function retrieve(pin) {
  const client = new Client({ name: 'pulse-experiment', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [bin('mcp', 'knolo-mcp'), '--config', config],
    cwd: home,
    env,
  });
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, JSON.stringify(r.content));
    return r.structuredContent ?? JSON.parse(r.content[0].text);
  };
  const hits = [];
  try {
    await client.connect(transport);
    for (const [i, query] of queries.entries()) {
      const result = await call('knolo_search', { query, limit: 5 });
      assert.equal(result.hits.length, 1, query);
      const { imageId, objectId, stateRoot, receiptId } = result.hits[0];
      assert.equal(stateRoot, pin.stateRoot);
      const item = await call('knolo_get', { imageId, objectId, stateRoot });
      assert.equal(item.objectId, objectId);
      assert.equal(item.stateRoot, pin.stateRoot);
      const body = item.content.slice(item.content.indexOf('\n\n') + 2);
      assert.equal(body, cards[i]);
      const checked = checkExamples(body);
      hits.push({ query, objectId, receiptId, checked });
    }
  } finally {
    await client.close();
  }
  assert.equal(new Set(hits.map((x) => x.objectId)).size, queries.length);
  return hits;
}

function exportHit(hit, name) {
  const path = join(home, name);
  run(
    cli,
    'receipt',
    'export',
    hit.receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    path
  );
  return path;
}

function verify(file, pin) {
  const report = JSON.parse(
    run(cli, 'receipt', 'verify', file, '--pack', image)
  );
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.decision, 'allow');
  assert.equal(report.redactedCaller, true);
  assert.equal(report.byteSha256, pin.byteSha256);
  assert.equal(report.stateRoot, pin.stateRoot);
  return report;
}

function requireCard(file, expected) {
  const { receipt } = read(file);
  const hits = receipt.queryResult.hits;
  assert.equal(hits.length, 1);
  assert.equal(hits[0].objectId, expected.objectId, 'different card');
  assert.equal(receipt.query, expected.query);
}

function proof(file, pin, expected) {
  const checked = verify(file, pin);
  requireCard(file, expected);
  const cite = JSON.parse(run(cli, 'receipt', 'cite', file, '--pack', image));
  assert.deepEqual(cite.pack, pin);
  return {
    query: expected.query,
    objectId: expected.objectId,
    verify: checked,
    cite,
  };
}

try {
  const pin = build();
  const hits = await retrieve(pin);
  const target = hits[3];
  const live = exportHit(target, 'live.json');
  const result = proof(live, pin, target);
  // Both queries replay. Only one cites the clock-rate counterexample.
  const other = exportHit(hits[2], 'other.json');
  verify(other, pin);
  assert.throws(() => requireCard(other, target), /different card/u);

  if (destination) {
    mkdirSync(destination);
    copyFileSync(image, join(destination, 'pulse.v5'));
    copyFileSync(policy, join(destination, 'policy.json'));
    copyFileSync(live, join(destination, 'query.receipt.json'));
    write(join(destination, 'proof.json'), result);
  } else {
    assert.ok(
      readFileSync(image).equals(readFileSync(join(here, 'pulse.v5'))),
      'rebuild changed image'
    );
    assert.deepEqual(read(policy), read(join(here, 'policy.json')));
    const readme = readFileSync(join(here, 'README.md'), 'utf8');
    assert.ok(
      readme.includes(pin.byteSha256) && readme.includes(pin.stateRoot)
    );
    const stored = proof(join(here, 'query.receipt.json'), pin, target);
    assert.deepEqual(stored, read(join(here, 'proof.json')));
  }
  console.log(
    JSON.stringify(
      {
        pin,
        cards: hits.length,
        examples: hits.reduce((n, h) => n + h.checked, 0),
        wrongCardRejected: true,
        integrity: result.verify.integrity,
      },
      null,
      2
    )
  );
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 3 });
}
