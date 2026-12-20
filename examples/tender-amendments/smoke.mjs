import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { buildBox, exportBox } from '@knolo/box';
import { openKnoloMcp } from '@knolo/mcp';
import { effectiveDeadline, readNotice } from './deadlines.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cli = resolve(here, '../../packages/cli/bin/knolo.mjs');
const query = 'Lakegate deadline';

function receipt(...args) {
  return execFileSync(process.execPath, [cli, 'receipt', ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 30000,
  });
}

async function retrieve(configPath, count) {
  const { server } = await openKnoloMcp(configPath);
  const [left, right] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'lakegate', version: '1.0.0' });
  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args });
    assert.ok(!response.isError, JSON.stringify(response.content));
    return response.structuredContent;
  }
  try {
    await Promise.all([client.connect(left), server.connect(right)]);
    const { hits, receipts } = await call('knolo_search', { query, limit: 8 });
    // This small corpus has exactly one result per record. Never resolve a
    // deadline from the top hit alone or an incomplete set of notices.
    assert.equal(hits.length, count);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].match, 'all');
    const records = [];
    for (const { imageId, objectId, stateRoot } of hits) {
      const { content } = await call('knolo_get', {
        imageId,
        objectId,
        stateRoot,
      });
      records.push(readNotice(content, objectId));
    }
    return { records, receiptId: receipts[0].receiptId };
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

async function snapshot(temp, name, folders, count) {
  const output = join(temp, name);
  const config = {
    output,
    grokHome: temp,
    agents: ['box'],
    scopes: {
      files: { roots: folders.map((folder) => join(here, folder)) },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  const pins = await buildBox(config);
  assert.deepEqual(pins.skipped, []);
  const report = await exportBox({
    config,
    out: join(output, 'export'),
    license: 'Apache-2.0',
    scopes: ['files'],
  });
  assert.equal(report.ok, true, JSON.stringify(report.findings));
  assert.equal(report.images[0].chunks, count);
  const image = report.images[0].path;
  const configPath = join(output, 'knolo-mcp-shared.json');
  const { records, receiptId } = await retrieve(configPath, count);
  const { sha256, stateRoot } = pins.scopes.files;
  const readme = await readFile(join(here, 'README.md'), 'utf8');
  assert.ok(
    readme.includes(sha256) && readme.includes(stateRoot),
    name + ' pin'
  );
  const bundle = join(output, 'search.json');
  receipt(
    'export',
    receiptId,
    '--config',
    configPath,
    '--redact',
    '--out',
    bundle
  );
  const args = [bundle, '--pack', image];
  const verified = JSON.parse(receipt('verify', ...args));
  const cited = JSON.parse(receipt('cite', ...args));
  assert.ok(verified.ok && verified.redactedCaller);
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.receiptId, receiptId);
  assert.equal(verified.decision, 'allow');
  assert.equal(verified.byteSha256, sha256);
  assert.equal(verified.stateRoot, stateRoot);
  assert.equal(cited.version, 'knolo-verified-answer-v1');
  assert.deepEqual(cited.pack, { byteSha256: sha256, stateRoot });
  const captured = JSON.parse(await readFile(bundle, 'utf8')).receipt;
  assert.equal(captured.query, query);
  assert.deepEqual(
    captured.queryResult.hits.map((hit) => hit.objectId).sort(),
    records.map((r) => r.objectId).sort()
  );
  console.log(
    name,
    records.length,
    'hits',
    verified.integrity,
    JSON.stringify(cited)
  );
  return { image, records, captured };
}

test('Lakegate: a replayable historical answer can be out of date', async () => {
  const parent = resolve(tmpdir());
  const temp = await mkdtemp(join(parent, 'knolo-lakegate-'));
  try {
    const first = await snapshot(temp, 'issued', ['notice'], 3);
    const second = await snapshot(temp, 'amended', ['notice', 'amendment'], 4);
    // A reviewer can replay the archived search even after receiving the
    // correction. It is still a receipt for the original snapshot only.
    const archived = join(here, 'issued.receipt.json');
    const old = JSON.parse(receipt('verify', archived, '--pack', first.image));
    assert.ok(old.ok && old.redactedCaller);
    assert.equal(old.integrity, 'record-and-replay');
    const saved = JSON.parse(await readFile(archived, 'utf8')).receipt;
    assert.equal(saved.query, query);
    assert.deepEqual(saved.queryResult, first.captured.queryResult);
    const citation = JSON.parse(
      receipt('cite', archived, '--pack', first.image)
    );
    const readme = await readFile(join(here, 'README.md'), 'utf8');
    assert.ok(readme.includes(citation.bundleSha256));
    assert.throws(
      () => receipt('verify', archived, '--pack', second.image),
      /pack byte digest mismatch/i
    );
    const before = effectiveDeadline(first.records, 'North', 'bids');
    const after = effectiveDeadline(second.records, 'North', 'bids');
    assert.equal(before.ref, 'NL1');
    assert.equal(before.due, '2030-04-04T14:00:00+02:00');
    assert.equal(after.ref, 'NL2');
    assert.equal(after.due, '2030-04-03T11:00:00+02:00');
    assert.equal(after.source, 'amendment/correction.md');
    assert.equal(after.locator, 'lines 1-10');
    console.log(
      `North bids: ${before.due} -> ${after.due} (${after.source}, ${after.locator})`
    );
    assert.deepEqual(
      effectiveDeadline(second.records.slice().reverse(), 'North', 'bids'),
      after
    );
    for (const [lot, event, ref] of [
      ['South', 'bids', 'SL1'],
      ['North', 'visits', 'NV1'],
    ]) {
      const unchanged = effectiveDeadline(first.records, lot, event);
      assert.equal(unchanged.ref, ref);
      assert.deepEqual(
        unchanged,
        effectiveDeadline(second.records, lot, event)
      );
    }
  } finally {
    assert.equal(dirname(temp), parent);
    await rm(temp, { recursive: true, force: true });
  }
});

test('only a complete, unambiguous chain yields a deadline', () => {
  assert.throws(() => readNotice('a shortened excerpt'), /Unrecognized/);
  const a = { ref: 'A', lot: 'North', event: 'bids' };
  const b = { ...a, ref: 'B', replaces: 'A' };
  const c = { ...b, ref: 'C', replaces: 'B' };
  const resolveNorth = (...rows) => effectiveDeadline(rows, 'North', 'bids');
  assert.equal(resolveNorth(c, a, b), c);
  assert.equal(resolveNorth(), undefined);
  assert.equal(resolveNorth(a, c), undefined); // missing amendment
  assert.equal(resolveNorth(a, b, b), undefined); // duplicate
  assert.equal(resolveNorth(a, b, { ...c, replaces: 'A' }), undefined); // fork
  assert.equal(resolveNorth(a, { ...b, replaces: 'C' }, c), undefined); // detached cycle
  assert.equal(resolveNorth({ ...a, lot: 'South' }, b), undefined);
  assert.equal(resolveNorth({ ...a, event: 'visits' }, b), undefined);
});
