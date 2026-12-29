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
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBox } from '@knolo/box';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { openKnoloMcp } from '@knolo/mcp';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { compare } from './compare.mjs';

const self = fileURLToPath(import.meta.url);
const here = dirname(self);
const cli = resolve(here, '../../packages/cli/bin/knolo.mjs');
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const filename = (rule) => rule + '.receipt.json';
const pinned = {
  sha256: '9d81bfbb8b172278144eeadc8711537ec9a43f8872b0134de75aca74392e76f7',
  stateRoot:
    'sha256-22fe9f5ea6dc3941a83c0c6bd727d9cbd6fddd1dd265132268495cbb55378d17',
};

function receipt(...args) {
  return JSON.parse(
    execFileSync(process.execPath, [cli, 'receipt', ...args], {
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    })
  );
}

async function build(temp) {
  // Copy just this handbook into an otherwise empty directory. In particular,
  // do not point Box at the directory containing either production cut.
  const notes = join(temp, 'notes'),
    output = join(temp, 'box');
  await mkdir(notes);
  const source = await readFile(join(here, 'handbook.md'), 'utf8');
  await writeFile(join(notes, 'handbook.md'), source.replaceAll('\r\n', '\n'));
  const { scopes } = await buildBox({
    output,
    grokHome: join(temp, 'unused'),
    agents: ['editor'],
    agentId: 'editor',
    scopes: {
      files: { roots: [notes] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  });
  assert.deepEqual(Object.keys(scopes), ['files']);
  assert.equal(scopes.files.sha256, pinned.sha256);
  assert.equal(scopes.files.stateRoot, pinned.stateRoot);
  return output;
}

async function openBook(path) {
  const bytes = await readFile(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), pinned.sha256);
  const image = mountKnowledgeImageV5(bytes);
  assert.equal(image.stateRoot, pinned.stateRoot);
  return new Map(image.objects.map((o) => [o.id, o]));
}

// A valid receipt for a different rule is not evidence for this decision.
export async function replay(folder, rule, book) {
  if (!/^VX[A-Z]+$/u.test(rule)) throw Error('Invalid pickup rule');
  const path = join(folder, 'handbook.v5');
  book ??= await openBook(path);
  const data = join(folder, filename(rule));
  const verified = receipt('verify', data, '--pack', path);
  assert.equal(verified.ok, true);
  assert.equal(verified.decision, 'allow');
  assert.equal(verified.redactedCaller, true);
  const bundle = await json(data);
  const record = bundle.receipt;
  assert.equal(record.query, rule);
  assert.equal(record.returned.length, 1);
  const { objectId } = record.returned[0];
  assert.equal(record.queryResult.hits[0].objectId, objectId);
  const doc = book.get(objectId);
  assert.ok(doc, 'Missing handbook entry');
  const note = new TextDecoder().decode(doc.bytes);
  const fields = /^# (VX[A-Z]+) — (.+)\n\nQueue: ([a-z-]+)$/mu.exec(note);
  assert.equal(fields?.[1], rule);
  const citation = receipt('cite', data, '--pack', path);
  assert.equal(citation.pack.byteSha256, pinned.sha256);
  assert.equal(citation.pack.stateRoot, pinned.stateRoot);
  return {
    rule,
    queue: fields[3],
    title: fields[2],
    lines: doc.meta.locator,
    objectId,
    verified,
    citation,
  };
}

async function route(rows, output, folder) {
  const image = join(folder, 'handbook.v5');
  await copyFile(join(output, 'files.v5'), image);
  const book = await openBook(image);
  const config = join(output, 'knolo-mcp.json');
  const { server } = await openKnoloMcp(config);
  const [left, right] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'voice-pickups', version: '1.0.0' });
  const evidence = new Map();
  try {
    await Promise.all([server.connect(left), client.connect(right)]);
    for (const rule of new Set(rows.map((row) => row.rule))) {
      const response = await client.callTool({
        name: 'knolo_search',
        arguments: { query: rule, limit: 1 },
      });
      assert.notEqual(response.isError, true);
      const { hits, receipts } = response.structuredContent;
      assert.equal(hits.length, 1);
      assert.equal(receipts.length, 1);
      assert.equal(receipts[0].stateRoot, pinned.stateRoot);
      receipt(
        'export',
        receipts[0].receiptId,
        '--redact',
        '--config',
        config,
        '--out',
        join(folder, filename(rule))
      );
      const entry = await replay(folder, rule, book);
      assert.equal(entry.verified.receiptId, receipts[0].receiptId);
      assert.equal(entry.objectId, hits[0].objectId);
      evidence.set(rule, entry);
    }
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
  return rows.map(({ id, rule }) => ({
    id,
    rule,
    queue: evidence.get(rule).queue,
  }));
}

export async function review(cuts, destination) {
  const rows = compare(cuts);
  const dir = resolve(destination);
  await mkdir(dir);
  const share = join(dir, 'evidence');
  await mkdir(share);
  const work = await mkdtemp(join(tmpdir(), 'knolo-voice-'));
  try {
    const output = await build(work);
    const result = await route(rows, output, share);
    await writeFile(
      join(dir, 'sheet.json'),
      JSON.stringify(result, null, 2) + '\n'
    );
    return result;
  } finally {
    // Only the fresh build scratch tree, never a caller's output path.
    if (dirname(work) === resolve(tmpdir()))
      await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === self) {
  const [op, dir, arg, ...rest] = process.argv.slice(2);
  if (op === 'review' && dir && !rest.length) {
    const result = await review(
      await json(arg || join(here, 'cuts.json')),
      dir
    );
    console.table(result);
    console.log(
      'Rule lookups verified:',
      new Set(result.map((x) => x.rule)).size
    );
  } else if (op === 'replay' && dir && arg && !rest.length) {
    console.log(JSON.stringify(await replay(dir, arg), null, 2));
  } else {
    console.error(
      'Usage: node run.mjs review NEW_DIR [cuts.json] | replay EVIDENCE_DIR VXROLE'
    );
    process.exitCode = 1;
  }
}
