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
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { assess, covers, readNotices } from './coverage.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const cli = join(here, '../../packages/cli/bin/knolo.mjs');
const boxBin = join(here, '../../packages/box/bin/knolo-box.mjs');
const mcp = join(here, '../../packages/mcp/bin/knolo-mcp.mjs');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const home = mkdtempSync(join(tmpdir(), 'knolo-atlas-'));
const pack = join(home, 'export', 'skills.v5');
const config = join(home, 'mcp.json');
const env = { HOME: home, USERPROFILE: home };
if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
const run = (bin, ...args) =>
  execFileSync(process.execPath, [bin, ...args], {
    cwd: home,
    encoding: 'utf8',
    env,
  });

function build() {
  const skills = join(home, 'skills');
  const source = join(skills, 'atlas');
  const managed = join(home, 'managed');
  const box = join(home, 'box.json');
  const out = join(home, 'export');
  mkdirSync(source, { recursive: true });
  for (const dir of [managed, out, join(home, 'audit')]) mkdirSync(dir);
  copyFileSync(join(here, 'SKILL.md'), join(source, 'SKILL.md'));
  run(
    boxBin,
    'init',
    '--config',
    box,
    '--skills',
    skills,
    '--managed-skills',
    managed,
    '--agent',
    'atlas'
  );
  run(boxBin, 'build', '--config', box);
  run(
    boxBin,
    'export',
    '--config',
    box,
    '--out',
    out,
    '--license',
    'Apache-2.0'
  );

  const { output } = json(box);
  const { sha256, stateRoot } = json(join(output, 'pins.json')).scopes.skills;
  const policyPath = join(output, 'policy.json');
  assert.deepEqual(
    readFileSync(pack),
    readFileSync(join(here, 'atlas.v5')),
    'Rebuild must match the shipped image'
  );
  const mount = {
    id: 'atlas',
    path: pack,
    sha256,
    stateRoot,
    policyPath,
    agents: ['atlas'],
    principal: 'box:reader',
  };
  writeFileSync(
    config,
    JSON.stringify({
      agentId: 'atlas',
      auditDir: join(home, 'audit'),
      mounts: [mount],
    })
  );
  return {
    image: mountKnowledgeImageV5(readFileSync(pack)),
    policy: json(policyPath),
    pin: { byteSha256: sha256, stateRoot },
  };
}

function checkBundle(bundle, pin) {
  const runReceipt = (cmd) =>
    JSON.parse(run(cli, 'receipt', cmd, bundle, '--pack', pack));
  const report = runReceipt('verify');
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.redactedCaller, true);
  assert.equal(report.byteSha256, pin.byteSha256);
  assert.equal(report.stateRoot, pin.stateRoot);
  const cite = runReceipt('cite');
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  assert.deepEqual(cite.pack, pin);
  const { receipt } = json(bundle);
  assert.equal(receipt.receiptId, report.receiptId);
  assert.equal(receipt.query, 'TileNotice');
  return { receipt, report, cite };
}

async function search(client, limit, pin) {
  const reply = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'TileNotice', limit },
  });
  assert.ok(!reply.isError, JSON.stringify(reply.content));
  const { hits, receipts } =
    reply.structuredContent ?? JSON.parse(reply.content[0].text);
  assert.equal(receipts.length, 1);
  const [{ receiptId }] = receipts;
  assert.ok(
    hits.every(
      (h) => h.receiptId === receiptId && h.stateRoot === pin.stateRoot
    )
  );
  const bundle = join(home, `query-${limit}.json`);
  run(
    cli,
    'receipt',
    'export',
    receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  const { receipt } = checkBundle(bundle, pin);
  assert.equal(receipt.receiptId, receiptId);
  assert.deepEqual(
    receipt.returned,
    hits.map(({ objectId, start, end }) => ({ objectId, start, end }))
  );
  return hits;
}

async function verify() {
  const { image, policy, pin } = build();
  const saved = checkBundle(join(here, 'search.receipt.json'), pin);
  console.log('receipt verify', JSON.stringify(saved.report));
  console.log('receipt cite', JSON.stringify(saved.cite));
  const client = new Client({ name: 'atlas', version: '1.0.0' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [mcp, '--config', config],
        env,
      })
    );
    const partial = await search(client, 2, pin);
    assert.equal(partial.length, 2);
    assert.throws(
      () => readNotices(image, partial),
      /Need all three distinct notices/
    );
    console.log(
      'Two-hit receipt verified. Coverage withheld until all three notices are present.'
    );
    const all = await search(client, 8, pin);
    assert.deepEqual(
      all.map((h) => h.objectId),
      saved.receipt.returned.map((h) => h.objectId)
    );
    assert.throws(
      () => readNotices(image, [all[0], all[0], all[1]]),
      /Need all three distinct notices/
    );
    const notices = readNotices(image, all);
    // The verified top two include the map but omit the overlapping hold.
    const shortList = new Set(partial.map((hit) => hit.objectId));
    const applicable = notices.filter((n) => covers(n.bbox, [-178, -8]));
    assert.deepEqual(applicable.map((n) => n.id).sort(), ['hold', 'mosaic']);
    assert.deepEqual(
      applicable.filter((n) => shortList.has(n.span.objectId)).map((n) => n.id),
      ['mosaic']
    );
    for (const [point, expected] of [
      [[179, -8], 'supported'],
      [[-179.5, -8], 'supported'],
      [[180, -8], 'supported'],
      [[-180, -8], 'supported'],
      [[176, -12], 'supported'],
      [[-176, -6], 'supported'],
      [[155, -8], 'supported'],
      [[-178, -8], 'contested'],
      [[-174, -8], 'refuted'],
      [[0, -8], 'unknown'],
      [[179, -5], 'unknown'],
    ]) {
      const decision = assess(image, policy, notices, point);
      assert.equal(decision, expected, JSON.stringify(point));
      console.log(point, decision);
    }
    assert.equal(covers([170, -10, 180, 0], [-180, -5]), true);
    assert.equal(covers([-180, -10, -170, 0], [180, -5]), true);
  } finally {
    await client.close();
  }
}

try {
  await verify();
} finally {
  rmSync(home, { recursive: true, force: true });
}
