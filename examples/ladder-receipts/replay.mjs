// Build and query an isolated Knolo Box. The only long-lived output is written
// to a new directory the caller names. No network or inherited Hub config.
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
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '@knolo/mcp';
import { note, readSnapshot, summarize } from './snapshot.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../..');
const [out, input, ...extra] = process.argv.slice(2);
if (!out || extra.length)
  throw new Error('Usage: node replay.mjs NEW_DIRECTORY [saved-ladder.json]');
const facts = summarize(readSnapshot(input ?? join(here, 'fixture.json')));
const markdown = note(facts, !input);
const dest = resolve(out);
mkdirSync(dest);
const home = mkdtempSync(join(tmpdir(), 'knolo-ladder-'));
const image = join(dest, 'skills.v5');
const bundle = join(dest, 'answer.receipt.json');

function run(tool, ...args) {
  const bin = tool === 'box' ? 'box/bin/knolo-box.mjs' : 'cli/bin/knolo.mjs';
  return execFileSync(
    process.execPath,
    [join(root, 'packages', bin), ...args],
    {
      cwd: home,
      encoding: 'utf8',
      timeout: 30000,
      env: {
        HOME: home,
        USERPROFILE: home,
        TMPDIR: home,
        TEMP: home,
        TMP: home,
        SystemRoot: process.env.SystemRoot,
      },
    }
  );
}

async function search(config) {
  const { server } = await createKnoloMcp(config);
  const client = new Client({ name: 'ladder-reader', version: '1.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const result = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'adjacent score reversals', limit: 1 },
    });
    assert.notEqual(result.isError, true);
    const { hits, receipts } = result.structuredContent;
    assert.equal(hits.length, 1);
    assert.ok(hits[0].excerpt.includes(facts.asOf));
    assert.ok(
      hits[0].excerpt.includes(
        `Adjacent score reversals: ${facts.reversals} of ${facts.count - 1}`
      )
    );
    return receipts[0].receiptId;
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

try {
  const skills = join(home, 'skills');
  const managed = join(home, 'managed');
  const box = join(home, 'box.json');
  const built = join(home, '.knolo', 'box');
  const config = join(built, 'knolo-mcp-shared.json');
  mkdirSync(join(skills, 'ladder'), { recursive: true });
  mkdirSync(managed);
  writeFileSync(join(skills, 'ladder', 'SKILL.md'), markdown);
  run(
    'box',
    'init',
    '--config',
    box,
    '--skills',
    skills,
    '--managed-skills',
    managed,
    '--agent',
    'reader'
  );
  run('box', 'build', '--config', box);
  run(
    'box',
    'export',
    '--config',
    box,
    '--out',
    join(home, 'export'),
    '--license',
    input ? 'CC-BY-4.0' : 'Apache-2.0'
  );
  copyFileSync(join(home, 'export', 'skills.v5'), image);
  const receiptId = await search(JSON.parse(readFileSync(config, 'utf8')));
  run(
    'cli',
    'receipt',
    'export',
    receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  const checked = JSON.parse(
    run('cli', 'receipt', 'verify', bundle, '--pack', image)
  );
  assert.equal(checked.ok, true);
  assert.equal(checked.integrity, 'record-and-replay');
  assert.equal(checked.redactedCaller, true);
  assert.equal(checked.decision, 'allow');
  const answer = JSON.parse(
    run('cli', 'receipt', 'cite', bundle, '--pack', image)
  );
  assert.equal(answer.pack.byteSha256, checked.byteSha256);
  assert.equal(answer.pack.stateRoot, checked.stateRoot);
  writeFileSync(join(dest, 'snapshot.md'), markdown);
  writeFileSync(
    join(dest, 'citation.json'),
    JSON.stringify(answer, null, 2) + '\n'
  );
  console.log(
    JSON.stringify(
      { ...facts, integrity: checked.integrity, pack: answer.pack },
      null,
      2
    )
  );
} finally {
  rmSync(home, { recursive: true, force: true });
}
