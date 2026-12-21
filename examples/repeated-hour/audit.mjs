// SPDX-License-Identifier: Apache-2.0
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
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { openKnoloMcp } from '@knolo/mcp';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { reconcile } from './reconcile.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const packages = join(here, '../../packages');
const box = join(packages, 'box/bin/knolo-box.mjs');
const cli = join(packages, 'cli/bin/knolo.mjs');
const work = mkdtempSync(join(tmpdir(), 'knolo-fold-'));
const file = (name) => join(work, name);
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const save = (path, value) =>
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
const hash = (path) =>
  createHash('sha256').update(readFileSync(path)).digest('hex');

function run(tool, ...args) {
  const result = spawnSync(process.execPath, [tool, ...args], {
    cwd: work,
    encoding: 'utf8',
    env: { ...process.env, HOME: work, USERPROFILE: work },
    timeout: 20000,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout;
}

function build() {
  const sources = read(join(here, 'bulletin.json'));
  for (const [key, body] of Object.entries(sources)) {
    assert.match(key, /^[a-z]+$/);
    const dir = file('skills/' + key);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), body + '\n');
  }
  mkdirSync(file('managed'));
  const config = file('box.json');
  run(
    box,
    'init',
    '--config',
    config,
    '--skills',
    file('skills'),
    '--managed-skills',
    file('managed'),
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
    file('export'),
    '--license',
    'Apache-2.0'
  );
  const pin = read(file('.knolo/box/pins.json')).scopes.skills;
  const image = file('export/skills.v5');
  assert.equal(hash(image), pin.sha256);
  const configPath = file('mcp.json');
  const mounts = [
    {
      id: 'meter',
      path: image,
      sha256: pin.sha256,
      stateRoot: pin.stateRoot,
      policyPath: file('.knolo/box/policy.json'),
      agents: ['reviewer'],
      principal: 'box:reader',
    },
  ];
  save(configPath, { agentId: 'reviewer', mounts, auditDir: file('audit') });
  return { configPath, image };
}

// Read only the spans named by this verified receipt. Check them against
// the in-memory response before passing any strings to the arithmetic.
function excerpts(image, bundle, hits) {
  const { receipt } = read(bundle);
  assert.equal(receipt.query, 'foldledger');
  assert.deepEqual(
    receipt.returned,
    hits.map(({ objectId, start, end }) => ({ objectId, start, end }))
  );
  const { objects } = mountKnowledgeImageV5(readFileSync(image));
  return receipt.returned.map(({ objectId, start, end }, i) => {
    const source = objects.find((row) => row.id === objectId);
    assert.ok(
      source && start >= 0 && start < end && end <= source.bytes.length
    );
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      source.bytes.subarray(start, end)
    );
    assert.equal(text, hits[i].excerpt);
    return text;
  });
}

async function audit() {
  const { configPath, image } = build();
  const { server } = await openKnoloMcp(configPath);
  const client = new Client({ name: 'foldledger', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(a), server.connect(b)]);
  try {
    for (const limit of [1, 8]) {
      const response = await client.callTool({
        name: 'knolo_search',
        arguments: { query: 'foldledger', limit },
      });
      assert.ok(!response.isError);
      const { hits, receipts } = response.structuredContent;
      assert.equal(receipts.length, 1);
      const id = receipts[0].receiptId;
      assert.ok(hits.every((hit) => hit.receiptId === id));
      const bundle = file('receipt-' + limit + '.json');
      run(
        cli,
        'receipt',
        'export',
        id,
        '--config',
        configPath,
        '--redact',
        '--out',
        bundle
      );
      const verify = JSON.parse(
        run(cli, 'receipt', 'verify', bundle, '--pack', image)
      );
      assert.equal(verify.ok, true);
      assert.equal(verify.redactedCaller, true);
      assert.equal(verify.integrity, 'record-and-replay');
      const texts = excerpts(image, bundle, hits);
      if (limit === 1) {
        assert.equal(hits.length, 1);
        assert.throws(() => reconcile(texts), /inventory/);
        console.log('One hit verified. Inventory incomplete. No total.');
        continue;
      }
      assert.equal(hits.length, 7);
      const answer = reconcile(texts);
      assert.deepEqual(answer, { values: [80, 65], totalWh: 145 });
      assert.deepEqual(reconcile([...texts].reverse()), answer);
      const change = (from, to) => texts.map((s) => s.replace(from, to));
      assert.throws(
        () => reconcile(change('05:00:00Z rev2 65Wh', '05:00:00Z rev2 66Wh')),
        /Conflicting/
      );
      assert.throws(
        () =>
          reconcile(change('01:00:00-03:00 rev1 80Wh', '01:00:00 rev1 80Wh')),
        /offset/
      );
      assert.throws(
        () => reconcile(texts.filter((s) => !s.includes('Sample B2'))),
        /inventory/
      );
      const cite = JSON.parse(
        run(cli, 'receipt', 'cite', bundle, '--pack', image)
      );
      assert.equal(cite.pack.byteSha256, hash(image));
      assert.equal(cite.bundleSha256, 'sha256-' + hash(bundle));
      console.log(JSON.stringify({ answer, verify, cite }, null, 2));
      if (process.argv[2] === '--save') {
        for (const [source, target] of [
          [image, 'meter.v5'],
          [bundle, 'receipt.json'],
        ]) {
          writeFileSync(join(here, target), readFileSync(source), {
            flag: 'wx',
          });
        }
      } else {
        assert.equal(hash(image), hash(join(here, 'meter.v5')));
        const stored = join(here, 'receipt.json');
        const storedProof = JSON.parse(
          run(cli, 'receipt', 'verify', stored, '--pack', image)
        );
        assert.equal(storedProof.ok, true);
        assert.equal(storedProof.redactedCaller, true);
        assert.deepEqual(reconcile(excerpts(image, stored, hits)), answer);
        const storedCite = JSON.parse(
          run(cli, 'receipt', 'cite', stored, '--pack', image)
        );
        assert.equal(storedCite.bundleSha256, 'sha256-' + hash(stored));
      }
    }
  } finally {
    await client.close();
    await server.close();
  }
}

try {
  await audit();
} finally {
  rmSync(work, { recursive: true, force: true });
}
