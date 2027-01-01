import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { plan } from './plan.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const query =
  'Which reruns fit the Windows and Linux coverage budget, and what are their limits?';
const home = mkdtempSync(join(tmpdir(), 'pairwise reruns '));
const dir = join(home, '.knolo', 'box');
const mount = join(dir, 'knolo-mcp.json');
const files = join(dir, 'files.v5');
const fresh = join(home, 'fresh.json');
const ref = join(here, 'receipt.json');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const bin = (name) =>
  join(
    here,
    '..',
    '..',
    'packages',
    name,
    'bin',
    name === 'cli' ? 'knolo.mjs' : 'knolo-' + name + '.mjs'
  );
// Box sees only a temporary home, two authored files and empty skill roots.
const env = { HOME: home, USERPROFILE: home };
if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
function run(name, ...args) {
  return JSON.parse(
    execFileSync(process.execPath, [bin(name), ...args], {
      env,
      cwd: home,
      encoding: 'utf8',
      timeout: 20000,
    })
  );
}

async function search() {
  const client = new Client({ name: 'runner-pairs', version: '1.0.0' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [bin('mcp'), '--config', mount],
        env,
        cwd: home,
      })
    );
    const response = await client.callTool({
      name: 'knolo_search',
      arguments: { query, imageIds: ['files'] },
    });
    assert.ok(!response.isError);
    const { hits, receipts } = response.structuredContent;
    assert.equal(receipts.length, 1);
    assert.ok(hits.every((h) => h.imageId === 'files'));
    for (const phrase of [
      'notes/inventory.txt',
      '## Coverage',
      '## Reruns',
      '## Limits',
    ]) {
      assert.ok(
        hits.some((h) => h.excerpt.includes(phrase)),
        phrase
      );
    }
    const id = receipts[0].receiptId;
    const exported = run(
      'cli',
      'receipt',
      'export',
      id,
      '--config',
      mount,
      '--out',
      fresh
    );
    assert.equal(exported.ok, true);
    const { receipt } = json(fresh);
    assert.equal(receipt.receiptId, id);
    assert.deepEqual(
      receipt.returned.map((r) => r.objectId),
      hits.map((h) => h.objectId)
    );
    return receipt.queryResult;
  } finally {
    await client.close();
  }
}

function verify(path) {
  const info = run('cli', 'receipt', 'verify', path, '--pack', files);
  assert.equal(info.ok, true);
  assert.equal(info.decision, 'allow');
  assert.equal(info.redactedCaller, false);
  const citation = run('cli', 'receipt', 'cite', path, '--pack', files);
  assert.equal(
    citation.pack.byteSha256,
    createHash('sha256').update(readFileSync(files)).digest('hex')
  );
  assert.equal(citation.pack.stateRoot, info.stateRoot);
  const { receipt } = json(path);
  assert.deepEqual(receipt.caller, {
    agentId: 'publisher',
    sessionId: 'runner-pairs',
  });
  assert.equal(receipt.query, query);
  assert.equal(receipt.imageId, 'files');
  return { receipt, info, citation };
}

try {
  const conf = join(home, 'box.json');
  const notes = join(home, 'notes');
  for (const name of ['notes', 'empty', 'managed']) mkdirSync(join(home, name));
  copyFileSync(join(here, 'policy.md'), join(notes, 'policy.md'));
  copyFileSync(join(here, 'matrix.json'), join(notes, 'inventory.txt'));
  run(
    'box',
    'init',
    '--config',
    conf,
    '--root',
    home,
    '--agent',
    'publisher',
    '--files',
    notes,
    '--skills',
    join(home, 'empty'),
    '--managed-skills',
    join(home, 'managed')
  );
  run('box', 'build', '--config', conf);
  assert.deepEqual(
    json(mount).mounts.map((m) => m.id),
    ['files']
  );
  const result = await search();
  verify(fresh);
  const stored = verify(ref);
  assert.deepEqual(readFileSync(files), readFileSync(join(here, 'files.v5')));
  assert.deepEqual(stored.receipt.queryResult, result);
  const report = plan(json(join(notes, 'inventory.txt')));
  console.log(
    JSON.stringify(
      { query, verified: stored.info, citation: stored.citation, report },
      null,
      2
    )
  );
} finally {
  rmSync(home, { recursive: true, force: true });
}
