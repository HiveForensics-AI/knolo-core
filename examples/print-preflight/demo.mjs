// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBox, exportBox } from '@knolo/box';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { chart, jobs } from './charts.mjs';

const cli = fileURLToPath(
  new URL('../../packages/cli/bin/knolo.mjs', import.meta.url)
);
const server = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
const sample = fileURLToPath(new URL('./sample.receipt.json', import.meta.url));
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function query(config, pin) {
  const client = new Client({ name: 'print-preflight', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [server, '--config', config],
  });
  async function call(name, args) {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, JSON.stringify(result.content));
    return result.structuredContent;
  }
  try {
    await client.connect(transport);
    const objectIds = new Set();
    let ticket;
    const short = await call('knolo_search', { query: '名刺' });
    assert.equal(short.hits.length, 0);
    for (const job of jobs) {
      const [name, label] = job;
      const english = await call('knolo_search', { query: name });
      // Unquoted terms shorter than three characters, such as 名刺, are dropped.
      const japanese = await call('knolo_search', { query: '"' + label + '"' });
      const hit = japanese.hits[0];
      assert.equal(japanese.hits.length, 1, label);
      assert.ok(english.hits.length > 0, name);
      assert.equal(hit.objectId, english.hits[0].objectId, name);
      assert.equal(hit.stateRoot, pin.stateRoot);
      const item = await call('knolo_get', {
        imageId: hit.imageId,
        objectId: hit.objectId,
        stateRoot: pin.stateRoot,
      });
      assert.ok(item.content.endsWith(chart(job).trimEnd()), name);
      objectIds.add(hit.objectId);
      if (label === '名刺') {
        assert.match(item.content, /\| 3 \| 97 × 61 \| 1146 × 721 \|/u);
        ticket = hit.receiptId;
      }
    }
    assert.equal(objectIds.size, jobs.length);
    assert.match(ticket, /^qr_/);
    return ticket;
  } finally {
    await client.close();
  }
}

async function run(root, destination) {
  const sources = path.join(root, 'charts');
  const output = path.join(root, 'box');
  const out = path.join(root, 'share');
  const config = {
    output,
    grokHome: root,
    agents: ['box'],
    scopes: {
      files: { roots: [sources] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  await mkdir(sources);
  for (const job of jobs) {
    await writeFile(path.join(sources, job[0] + '.md'), chart(job));
  }
  const { scopes } = await buildBox(config);
  const pin = scopes.files;
  const published = await exportBox({
    config,
    out,
    license: 'Apache-2.0',
    scopes: ['files'],
  });
  assert.ok(published.ok, JSON.stringify(published.findings));
  assert.equal(published.images[0].chunks, jobs.length);
  assert.equal(sha256(await readFile(path.join(out, 'files.v5'))), pin.sha256);

  const mount = path.join(output, 'knolo-mcp.json');
  const id = await query(mount, pin);
  function receipt(...args) {
    return JSON.parse(
      execFileSync(process.execPath, [cli, 'receipt', ...args], {
        cwd: out,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 30000,
      })
    );
  }
  const bundle = 'card.receipt.json';
  receipt('export', id, '--config', mount, '--redact', '--out', bundle);
  const verify = receipt('verify', bundle, '--pack', 'files.v5');
  const cite = receipt('cite', bundle, '--pack', 'files.v5');
  assert.equal(verify.ok, true);
  assert.equal(verify.receiptId, id);
  assert.equal(verify.redactedCaller, true);
  assert.equal(verify.integrity, 'record-and-replay');
  assert.deepEqual(cite.pack, {
    byteSha256: pin.sha256,
    stateRoot: pin.stateRoot,
  });
  assert.equal(
    cite.bundleSha256,
    'sha256-' + sha256(await readFile(path.join(out, bundle)))
  );

  // Check the committed receipt against the newly built image as a second reader.
  const replay = receipt('verify', sample, '--pack', 'files.v5');
  assert.equal(replay.integrity, 'record-and-replay');
  assert.equal(replay.stateRoot, pin.stateRoot);
  assert.equal(replay.byteSha256, pin.sha256);
  // A different valid revision must fail replay even when the cited chart is unchanged.
  await writeFile(
    path.join(sources, 'bookmark.md'),
    chart(['bookmark', 'しおり', 50, 148])
  );
  const revision = await buildBox(config);
  assert.notEqual(revision.scopes.files.stateRoot, pin.stateRoot);
  assert.throws(
    () => receipt('verify', bundle, '--pack', path.join(output, 'files.v5')),
    (error) =>
      error.status === 1 &&
      /Receipt bundle pack byte digest mismatch/.test(error.stderr)
  );

  if (destination) {
    await mkdir(destination);
    for (const file of ['files.v5', bundle]) {
      await copyFile(path.join(out, file), path.join(destination, file));
    }
  }
  console.log(
    JSON.stringify({ verify, cite, replayedSample: replay.receiptId }, null, 2)
  );
}

const root = await mkdtemp(path.join(tmpdir(), 'knolo print '));
try {
  await run(root, process.argv[2]);
} finally {
  await rm(root, { recursive: true, force: true });
}
