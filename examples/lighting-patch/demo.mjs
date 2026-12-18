import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '../../packages/mcp/dist/index.js';
import { repatch } from './patch.mjs';

const local = (path) => fileURLToPath(new URL(path, import.meta.url));
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const home = await mkdtemp(join(tmpdir(), 'knolo-lighting-patch-'));
const image = join(home, 'share', 'files.v5');
const config = join(home, 'box', 'knolo-mcp-shared.json');
const cli = local('../../packages/cli/bin/knolo.mjs');
const query = 'moonhall';

function run(bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd: home,
    encoding: 'utf8',
    env: { HOME: home, USERPROFILE: home, SystemRoot: process.env.SystemRoot },
  });
}

async function build() {
  const box = local('../../packages/box/bin/knolo-box.mjs');
  const file = join(home, 'box.json');
  const scopes = {
    files: { roots: [local('./sources/')] },
    skills: { roots: [] },
    memory: { roots: [] },
    transcripts: { roots: [] },
  };
  await writeFile(
    file,
    JSON.stringify({
      grokHome: join(home, 'empty'),
      output: join(home, 'box'),
      scopes,
    })
  );
  run(box, 'build', '--config', file);
  run(
    box,
    'export',
    '--config',
    file,
    '--scope',
    'files',
    '--license',
    'Apache-2.0',
    '--out',
    join(home, 'share')
  );
  const settings = await json(config);
  assert.equal(settings.mounts.length, 1);
  const [{ sha256, stateRoot }] = settings.mounts;
  assert.deepEqual({ sha256, stateRoot }, await json(local('./pin.json')));
  return settings;
}

async function collect(settings) {
  const { server } = await createKnoloMcp(settings);
  const client = new Client({ name: 'lighting-patch', version: '1.0.0' });
  const [left, right] = InMemoryTransport.createLinkedPair();
  async function call(name, args) {
    const answer = await client.callTool({ name, arguments: args });
    if (answer.isError) throw new Error(answer.content[0].text);
    return answer.structuredContent;
  }
  try {
    await Promise.all([client.connect(left), server.connect(right)]);
    const { hits, receipts } = await call('knolo_search', { query, limit: 3 });
    assert.equal(receipts.length, 1);
    assert.equal(hits.length, 3);
    const id = receipts[0].receiptId;
    const evidence = new Map();
    for (const { receiptId, objectId, imageId, stateRoot } of hits) {
      assert.equal(receiptId, id);
      const { content } = await call('knolo_get', {
        objectId,
        imageId,
        stateRoot,
      });
      evidence.set(objectId, content);
    }
    assert.equal(evidence.size, 3);
    return { id, evidence };
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

async function replay(bundle, evidence) {
  const verify = JSON.parse(
    run(cli, 'receipt', 'verify', bundle, '--pack', image)
  );
  assert.equal(verify.ok, true);
  assert.equal(verify.redactedCaller, true);
  const cite = JSON.parse(run(cli, 'receipt', 'cite', bundle, '--pack', image));
  assert.equal(cite.pack.byteSha256, verify.byteSha256);
  assert.equal(cite.pack.stateRoot, verify.stateRoot);
  const { receipt } = await json(bundle);
  assert.equal(receipt.query, query);
  assert.deepEqual(
    receipt.returned,
    [...evidence].map(([objectId, text]) => ({
      objectId,
      start: 0,
      end: Buffer.byteLength(text),
    }))
  );
  return { verify, cite };
}

// Each retrieved passage owns a different record. Never parse a search excerpt.
function deskSheet(evidence) {
  const fields = {
    fixtures: ['fixtures'],
    modes: ['modes'],
    request: ['change'],
  };
  const job = {};
  const pending = new Set(Object.keys(fields));
  for (const text of evidence.values()) {
    const lines = text.trim().split(/\r?\n/u);
    const header = /^Moonhall \| (\w+) \| rehearsal F9$/mu.exec(text);
    assert.ok(
      header && pending.delete(header[1]),
      'unexpected or repeated record'
    );
    assert.equal(lines[0], `source: sources/${header[1]}.txt`);
    const data = JSON.parse(lines.at(-1));
    assert.deepEqual(Object.keys(data).sort(), fields[header[1]]);
    Object.assign(job, data);
  }
  assert.equal(pending.size, 0);
  return job;
}

try {
  const { id, evidence } = await collect(await build());
  const bundle = join(home, 'live.json');
  run(
    cli,
    'receipt',
    'export',
    id,
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  assert.equal((await replay(bundle, evidence)).verify.receiptId, id);
  const recorded = await replay(local('./receipt.json'), evidence);
  assert.deepEqual(recorded, await json(local('./verification.json')));
  console.log(JSON.stringify(recorded, null, 2));

  const job = deskSheet(evidence);
  const report = repatch(job);
  assert.deepEqual(report, {
    universe: 1,
    requested: { start: 101, end: 114 },
    overflow: 0,
    conflicts: [
      { fixture: 'fill', start: 109, end: 112 },
      { fixture: 'eye', start: 114, end: 114 },
    ],
    suggested: { start: 118, end: 131 },
  });
  // Reuse the very same sheet, changing only the requested profile.
  const original = repatch({ ...job, change: ['solo', 'basic'] });
  assert.deepEqual(original.conflicts, []);
  assert.deepEqual(original.suggested, { start: 101, end: 108 });
  console.log(JSON.stringify(report, null, 2));
} finally {
  await rm(home, { recursive: true, force: true });
}
