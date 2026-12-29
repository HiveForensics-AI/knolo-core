// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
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

const here = fileURLToPath(new URL('.', import.meta.url));
const packages = resolve(here, '../../packages');
const box = join(packages, 'box/bin/knolo-box.mjs');
const mcp = join(packages, 'mcp/bin/knolo-mcp.mjs');
const cli = join(packages, 'cli/bin/knolo.mjs');
const scratch = mkdtempSync(join(tmpdir(), 'transit-'));
const query = 'Mercado nocturna este';

function run(bin, ...args) {
  return JSON.parse(
    execFileSync(process.execPath, [bin, ...args], {
      cwd: scratch,
      encoding: 'utf8',
      timeout: 30000,
    })
  );
}

async function snapshot(revision) {
  const home = join(scratch, revision);
  const root = join(home, 'notices');
  const output = join(home, 'out');
  const config = join(home, 'box.json');
  mkdirSync(root, { recursive: true });
  for (const file of ['east.md', 'west.md', 'day.md']) {
    const source =
      revision === 'A' && file === 'east.md'
        ? join(here, 'previous.md')
        : join(here, 'notices', file);
    writeFileSync(
      join(root, file),
      readFileSync(source, 'utf8').replaceAll('\r\n', '\n')
    );
  }
  writeFileSync(
    config,
    JSON.stringify({
      grokHome: home,
      output,
      autoRebuild: false,
      scopes: {
        files: { roots: [root] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  run(box, 'build', '--config', config);
  const exported = run(
    box,
    'export',
    '--config',
    config,
    '--license',
    'Apache-2.0',
    '--out',
    join(home, 'public')
  );
  assert.deepEqual(exported.findings, []);
  assert.equal(exported.images.length, 1);
  const image = join(home, 'public', 'files.v5');
  const mount = join(output, 'knolo-mcp.json');
  const client = new Client({ name: 'transit-notices', version: '1.0.0' });
  async function find(text, expected) {
    const response = await client.callTool({
      name: 'knolo_search',
      arguments: { imageIds: ['files'], query: text },
    });
    assert.ok(!response.isError, JSON.stringify(response.content));
    const { hits } = response.structuredContent;
    assert.equal(hits.length, 1, text);
    assert.equal(hits[0].match, 'all');
    assert.ok(hits[0].excerpt.includes(expected), text);
    return hits[0];
  }
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [mcp, '--config', mount],
      })
    );
    const hit = await find(query, revision === 'A' ? 'andén B' : 'andén C');
    if (revision === 'B') {
      const english = await find('Mercado night eastbound', 'bay C');
      assert.equal(english.objectId, hit.objectId);
      await find('Mercado night westbound', 'Bay D');
      await find('Mercado diurna este', 'andén A');
    }
    const bundle = join(home, 'night.json');
    run(
      cli,
      'receipt',
      'export',
      hit.receiptId,
      '--config',
      mount,
      '--redact',
      '--out',
      bundle
    );
    const verified = run(cli, 'receipt', 'verify', bundle, '--pack', image);
    assert.equal(verified.ok, true);
    assert.equal(verified.redactedCaller, true);
    assert.equal(verified.stateRoot, hit.stateRoot);
    const citation = run(cli, 'receipt', 'cite', bundle, '--pack', image);
    assert.equal(citation.pack.stateRoot, hit.stateRoot);
    console.log(revision, verified.stateRoot, verified.byteSha256);
    return { image, bundle };
  } finally {
    await client.close();
  }
}

try {
  const old = await snapshot('A');
  const current = await snapshot('B');
  // Fresh receipts have new IDs. The published receipt must replay against
  // the rebuild, and the two images must be byte-for-byte identical.
  const published = join(here, 'night.json');
  assert.deepEqual(
    readFileSync(current.image),
    readFileSync(join(here, 'mercado.v5'))
  );
  const replay = run(
    cli,
    'receipt',
    'verify',
    published,
    '--pack',
    current.image
  );
  assert.equal(replay.ok, true);
  assert.equal(replay.redactedCaller, true);
  assert.equal(
    JSON.parse(readFileSync(published, 'utf8')).receipt.query,
    query
  );
  const pointer = run(
    cli,
    'receipt',
    'cite',
    published,
    '--pack',
    current.image
  );
  assert.equal(
    pointer.bundleSha256,
    'sha256-45e2833c59d378a6475c04273e0d3993d5ef22a70096d2913299c28375e1bfdf'
  );
  for (const action of ['verify', 'cite']) {
    const wrong = spawnSync(
      process.execPath,
      [cli, 'receipt', action, old.bundle, '--pack', current.image],
      { encoding: 'utf8', timeout: 30000 }
    );
    assert.ifError(wrong.error);
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /pack byte digest mismatch/i);
    assert.equal(wrong.stdout, '');
  }
  console.log(
    'PASS: both revisions replay. The old receipt cannot cite the new image.'
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
