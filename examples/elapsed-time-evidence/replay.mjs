// SPDX-License-Identifier: Apache-2.0
// Offline example. Only synthetic questions are sent to the local stdio server.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { assess, drills, questions, sample } from './elapsed.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const box = join(root, 'packages/box/bin/knolo-box.mjs');
const cli = join(root, 'packages/cli/bin/knolo.mjs');
const mcp = join(root, 'packages/mcp/bin/knolo-mcp.mjs');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const save = (path, value) =>
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
const tmp = realpathSync(tmpdir());
const sandbox = mkdtempSync(join(tmp, 'knolo-span-'));
const env = {
  HOME: sandbox,
  USERPROFILE: sandbox,
  TMPDIR: sandbox,
  TEMP: sandbox,
  TMP: sandbox,
};
for (const key of ['SystemRoot', 'PATH', 'SystemDrive']) {
  if (process.env[key]) env[key] = process.env[key];
}
function run(bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd: sandbox,
    env,
    encoding: 'utf8',
    timeout: 30000,
    windowsHide: true,
  });
}

function build() {
  const from = join(sandbox, 'notes');
  const managed = join(sandbox, 'managed');
  const config = join(sandbox, 'box.json');
  const out = join(sandbox, 'public');
  mkdirSync(managed);
  const source = readFileSync(join(here, 'notes.md'), 'utf8').replaceAll(
    '\r\n',
    '\n'
  );
  const sections = source.split(/^## /m).slice(1);
  const indexed = new Set();
  for (const section of sections) {
    const [key, ...lines] = section.split('\n');
    assert.ok(Object.hasOwn(questions, key) && !indexed.has(key));
    indexed.add(key);
    const title = 'elapsed-' + key;
    const dest = join(from, title);
    mkdirSync(dest, { recursive: true });
    const body = lines.join('\n').trim();
    assert.ok(body.startsWith(questions[key]));
    const front = [
      '---',
      'name: ' + title,
      'description: ' + questions[key],
      '---',
      '',
    ];
    writeFileSync(
      join(dest, 'SKILL.md'),
      [...front, '# ' + title, '', body, ''].join('\n')
    );
  }
  assert.equal(indexed.size, Object.keys(questions).length);
  run(
    box,
    'init',
    '--config',
    config,
    '--skills',
    from,
    '--managed-skills',
    managed,
    '--agent',
    'publisher'
  );
  run(box, 'build', '--config', config);
  run(
    box,
    'export',
    '--config',
    config,
    '--out',
    out,
    '--license',
    'Apache-2.0'
  );
  const report = json(join(out, 'export-report.json'));
  assert.equal(report.ok, true);
  assert.deepEqual(report.findings, []);
  assert.equal(report.images.length, 1);
  const { sha256, stateRoot, scope } = report.images[0];
  assert.equal(scope, 'skills');
  return {
    path: join(out, 'skills.v5'),
    policyPath: join(json(config).output, 'policy.json'),
    sha256,
    stateRoot,
  };
}

function checkBundle(bundle, image) {
  const check = JSON.parse(
    run(cli, 'receipt', 'verify', bundle, '--pack', image.path)
  );
  const cite = JSON.parse(
    run(cli, 'receipt', 'cite', bundle, '--pack', image.path)
  );
  assert.equal(check.ok, true);
  assert.equal(check.integrity, 'record-and-replay');
  assert.equal(check.decision, 'allow');
  assert.equal(check.redactedCaller, true);
  assert.equal(check.byteSha256, image.sha256);
  assert.equal(check.stateRoot, image.stateRoot);
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  assert.equal(cite.pack.byteSha256, image.sha256);
  assert.equal(cite.pack.stateRoot, image.stateRoot);
  return { check, cite };
}

async function query(image) {
  const config = join(sandbox, 'reader.json');
  const auditDir = join(sandbox, 'audit');
  mkdirSync(auditDir);
  const agentId = 'timer-reader';
  save(config, {
    agentId,
    auditDir,
    mounts: [
      { ...image, id: 'skills', agents: [agentId], principal: 'box:reader' },
    ],
  });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcp, '--config', config],
    env,
    cwd: sandbox,
  });
  const client = new Client({
    name: 'elapsed-time-evidence',
    version: '1.0.0',
  });
  const proof = new Map();
  try {
    await client.connect(transport);
    for (const fixture of drills) {
      const result = assess(sample(fixture));
      assert.equal(result.rule, fixture.rule);
      assert.equal(result.slow, fixture.slow);
      const key = result.rule;
      if (!proof.has(key)) {
        const reply = await client.callTool({
          name: 'knolo_search',
          arguments: { query: questions[key], limit: 1 },
        });
        assert.ok(!reply.isError, JSON.stringify(reply.content));
        const payload =
          reply.structuredContent ??
          JSON.parse(reply.content.find((x) => x.type === 'text').text);
        const hit = payload.hits[0];
        assert.ok(hit, key + ' must retrieve a note');
        assert.ok(
          hit.excerpt.includes('notes/elapsed-' + key + '/SKILL.md'),
          'unexpected top source for ' + key
        );
        assert.ok(
          hit.excerpt.includes(questions[key]),
          'missing question for ' + key
        );
        const receipt = payload.receipts?.[0]?.receiptId ?? hit.receiptId;
        assert.match(receipt, /^qr_[a-z0-9]+$/);
        const bundle = join(sandbox, key + '.receipt.json');
        // Use the CLI stdout form so replay also works on volumes without hard links.
        const exported = run(
          cli,
          'receipt',
          'export',
          receipt,
          '--config',
          config,
          '--redact'
        );
        writeFileSync(bundle, exported, { flag: 'wx' });
        const recorded = json(bundle).receipt;
        assert.equal(recorded.query, questions[key]);
        assert.equal(recorded.receiptId, receipt);
        assert.equal(recorded.queryResult.hits[0].objectId, hit.objectId);
        const { check, cite } = checkBundle(bundle, image);
        assert.equal(check.receiptId, receipt);
        proof.set(key, { bundle, check, cite });
      }
      console.log(
        fixture.label,
        result.wallDeltaMs,
        result.elapsedNs,
        result.slow,
        key
      );
    }
    assert.equal(proof.size, Object.keys(questions).length);
    return proof;
  } finally {
    await client.close();
  }
}

async function replay() {
  const image = build();
  const proofs = await query(image);
  const { sha256, stateRoot } = image;
  const { bundle, check, cite } = proofs.get('ahead');
  const recorded = { sha256, stateRoot, check, cite };
  if (process.argv[2] === '--export' && process.argv.length === 4) {
    const dest = resolve(process.argv[3]);
    mkdirSync(dest); // Refuse to replace an existing fixture directory.
    copyFileSync(image.path, join(dest, 'elapsed.v5'));
    copyFileSync(bundle, join(dest, 'ahead.receipt.json'));
    save(join(dest, 'recorded.json'), recorded);
  } else {
    assert.equal(
      process.argv.length,
      2,
      'Usage: node replay.mjs [--export NEW_DIRECTORY]'
    );
    const original = json(join(here, 'recorded.json'));
    const packed = join(here, 'elapsed.v5');
    assert.deepEqual(readFileSync(image.path), readFileSync(packed));
    assert.equal(sha256, original.sha256);
    assert.equal(stateRoot, original.stateRoot);
    const prior = join(here, 'ahead.receipt.json');
    assert.equal(json(prior).receipt.query, questions.ahead);
    const old = checkBundle(prior, { path: packed, sha256, stateRoot });
    assert.deepEqual(old.check, original.check);
    assert.deepEqual(old.cite, original.cite);
    console.log('Recorded receipt and regenerated image agree.');
  }
  console.log('Live queries verified and cited:', proofs.size);
  console.log('Image:', sha256, stateRoot);
}

try {
  await replay();
} finally {
  if (dirname(sandbox) === tmp && basename(sandbox).startsWith('knolo-span-')) {
    rmSync(sandbox, { recursive: true, force: true, maxRetries: 3 });
  }
}
