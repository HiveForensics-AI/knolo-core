import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '../../packages/mcp/dist/index.js';

const local = (path) => fileURLToPath(new URL(path, import.meta.url));
const home = await mkdtemp(join(tmpdir(), 'knolo-endings-'));
const image = join(home, 'share', 'files.v5');
const config = join(home, 'box', 'knolo-mcp-shared.json');
const box = local('../../packages/box/bin/knolo-box.mjs');
const cli = local('../../packages/cli/bin/knolo.mjs');

function run(bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd: home,
    encoding: 'utf8',
    env: { HOME: home, USERPROFILE: home, SystemRoot: process.env.SystemRoot },
  }).trim();
}

async function build() {
  const path = join(home, 'box.json');
  await writeFile(
    path,
    JSON.stringify({
      grokHome: join(home, 'empty'),
      output: join(home, 'box'),
      scopes: {
        files: { roots: [local('./score/')] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  run(box, 'build', '--config', path);
  run(
    box,
    'export',
    '--config',
    path,
    '--out',
    join(home, 'share'),
    '--scope',
    'files',
    '--license',
    'Apache-2.0'
  );
  const settings = JSON.parse(await readFile(config, 'utf8'));
  assert.equal(settings.mounts.length, 1);
  const [{ sha256, stateRoot }] = settings.mounts;
  const expected = JSON.parse(await readFile(local('./pin.json'), 'utf8'));
  assert.deepEqual({ sha256, stateRoot }, expected);
  assert.ok(
    (await readFile(image)).equals(await readFile(local('./replay/files.v5'))),
    'Rebuilt image differs from the replay fixture'
  );
  return settings;
}

const client = new Client({ name: 'rehearsal', version: '1.0.0' });
async function call(name, args) {
  const response = await client.callTool({ name, arguments: args });
  if (response.isError) throw new Error(response.content[0].text);
  return response.structuredContent;
}

// Get the exact object selected by the query, independent of the excerpt limit.
async function lookup(query) {
  const { hits, receipts } = await call('knolo_search', { query });
  assert.equal(hits.length, 1, query);
  assert.equal(receipts.length, 1);
  const { imageId, objectId, stateRoot, receiptId } = hits[0];
  assert.equal(receipts[0].receiptId, receiptId);
  const { content } = await call('knolo_get', { imageId, objectId, stateRoot });
  return { content, objectId, receiptId };
}

async function replay(bundle, word, objectId, content, receiptId) {
  const report = JSON.parse(
    run(cli, 'receipt', 'verify', bundle, '--pack', image)
  );
  assert.equal(report.ok, true);
  assert.equal(report.redactedCaller, true);
  if (receiptId) assert.equal(report.receiptId, receiptId);
  const cite = JSON.parse(run(cli, 'receipt', 'cite', bundle, '--pack', image));
  assert.equal(cite.pack.byteSha256, report.byteSha256);
  assert.equal(cite.pack.stateRoot, report.stateRoot);

  // Bind the verified bundle to the exact passage returned by the live mount.
  const { receipt } = JSON.parse(await readFile(bundle, 'utf8'));
  assert.equal(receipt.query, word);
  assert.deepEqual(receipt.returned, [
    { objectId, start: 0, end: Buffer.byteLength(content) },
  ]);
  assert.deepEqual(
    receipt.queryResult.hits.map((hit) => hit.objectId),
    [objectId]
  );
  return { verify: report, cite };
}

async function cue(word) {
  const { content, objectId, receiptId } = await lookup(word);
  const bundle = join(home, word + '.json');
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
  await replay(bundle, word, objectId, content, receiptId);
  const recorded = await replay(
    local('./replay/' + word + '.json'),
    word,
    objectId,
    content
  );
  const expected = JSON.parse(
    await readFile(local('./verification.json'), 'utf8')
  );
  assert.deepEqual(
    { word, ...recorded },
    expected.find((row) => row.word === word)
  );
  console.log(JSON.stringify({ word, ...recorded }, null, 2));

  const fields =
    /Written bar: (\d+)\nVisit: (\d+)\nNext bar: (\d+)\nNext pitch: ([A-G]\d)/u.exec(
      content
    );
  assert.ok(fields, word);
  return {
    bar: Number(fields[1]),
    visit: Number(fields[2]),
    next: Number(fields[3]),
    pitch: fields[4],
  };
}

// Use the independent playback order and pitches from the score, not the cue.
function supports(score, writtenBar, visit, cue) {
  const route = /^Playback: ([\d ]+)$/mu.exec(score)[1].split(' ').map(Number);
  const pitches = new Map(
    [...score.matchAll(/^Bar (\d+) +([A-G]\d)/gmu)].map(([, bar, pitch]) => [
      Number(bar),
      pitch,
    ])
  );
  const visits = route.flatMap((bar, i) => (bar === writtenBar ? [i] : []));
  const position = visits[visit - 1];
  if (position === undefined || position + 1 >= route.length) return false;
  const next = route[position + 1];
  return (
    cue.bar === writtenBar &&
    cue.visit === visit &&
    cue.next === next &&
    cue.pitch === pitches.get(next)
  );
}

async function play() {
  const { server } = await createKnoloMcp(await build());
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ]);
    const { content: score } = await lookup('playback');
    const first = await cue('turnback');
    const second = await cue('homeward');

    // A host that indexes only by written bar would accept both swaps.
    for (const [visit, right, wrong] of [
      [1, first, second],
      [2, second, first],
    ]) {
      assert.ok(supports(score, 3, visit, right));
      assert.ok(!supports(score, 3, visit, wrong));
      assert.ok(!supports(score, 3, visit, { ...wrong, visit }));
      console.log(
        'Bar 3, visit %d -> bar %d (%s). Swapped cue rejected by host.',
        visit,
        right.next,
        right.pitch
      );
    }
    assert.ok(!supports(score, 3, 3, second));
    assert.ok(!supports(score, 3, 1, { ...first, pitch: second.pitch }));
  } finally {
    await client.close();
    await server.close();
  }
}
try {
  await play();
} finally {
  await rm(home, { recursive: true, force: true });
}
