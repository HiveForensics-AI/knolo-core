import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
} from '@knolo/core';
import * as core from '@knolo/core';
import { runReceiptCli } from '../../cli/bin/receipt.mjs';

let networkCalls = 0;
function rejectNetwork() {
  networkCalls += 1;
  throw new Error('network disabled');
}
globalThis.fetch = rejectNetwork;
http.request = rejectNetwork;
http.get = rejectNetwork;
https.request = rejectNetwork;
https.get = rejectNetwork;

const tools = await import('../dist/index.js');
const { citeKnoloReceiptBundle, verifyKnoloReceiptBundle } = tools;

const here = path.dirname(fileURLToPath(import.meta.url));
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = stable(value[key]);
    }
    return sorted;
  }
  return value;
}

function imageWith(text) {
  return createKnowledgeImageV5({
    actor: 'receipt-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

function queryBundle(image, text = 'billing note') {
  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';
  const queryResult = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const hit = authorization.allowedHits[0];
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: 'run-1' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 4,
    queryResult,
    authorization,
    returned: hit
      ? [{ objectId: hit.objectId, start: 0, end: Math.min(7, text.length) }]
      : [],
  };
  const receipt = {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: receipt.byteSha256,
      stateRoot: receipt.stateRoot,
      reference: 'hiveforensicsai/refund-notes@1.0.0',
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt,
  };
}

function evidenceBundle(image) {
  const body = {
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: 'er_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    tool: 'knolo_kite_verify',
    graphSha256: null,
    outcome: { ok: true, status: 'SATISFIED', code: 'ok' },
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: {
      byteSha256: body.byteSha256,
      stateRoot: body.stateRoot,
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...body,
      recordDigest: createHash('sha256')
        .update(JSON.stringify(stable(body)))
        .digest('hex'),
    },
  };
}

function bundleBytes(bundle) {
  return new TextEncoder().encode(`${JSON.stringify(bundle, null, 2)}\n`);
}

test('verify and cite a query bundle without a network call', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const bytes = bundleBytes(bundle);
  const before = networkCalls;
  const report = verifyKnoloReceiptBundle(bundle, image.bytes);
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.receiptId, bundle.receipt.receiptId);
  const answer = citeKnoloReceiptBundle(bytes, image.bytes);
  assert.equal(answer.version, 'knolo-verified-answer-v1');
  assert.equal(answer.bundleSha256, `sha256-${sha256(bytes)}`);
  assert.equal(answer.pack.byteSha256, bundle.pack.byteSha256);
  assert.equal(answer.pack.stateRoot, bundle.pack.stateRoot);
  assert.equal(answer.pack.reference, 'hiveforensicsai/refund-notes@1.0.0');
  assert.deepEqual(Object.keys(answer).sort(), [
    'bundleSha256',
    'pack',
    'version',
  ]);
  assert.equal(networkCalls, before);
});

test('cite hashes the file bytes and omits a missing pack reference', () => {
  const image = imageWith('billing note');
  const bundle = evidenceBundle(image);
  const pretty = bundleBytes(bundle);
  const compact = new TextEncoder().encode(JSON.stringify(bundle));
  const prettyAnswer = citeKnoloReceiptBundle(pretty, image.bytes);
  const compactAnswer = citeKnoloReceiptBundle(compact, image.bytes);
  assert.equal(prettyAnswer.bundleSha256, `sha256-${sha256(pretty)}`);
  assert.notEqual(prettyAnswer.bundleSha256, compactAnswer.bundleSha256);
  assert.equal(compactAnswer.pack.reference, undefined);
  assert.deepEqual(Object.keys(compactAnswer.pack).sort(), [
    'byteSha256',
    'stateRoot',
  ]);
  const report = verifyKnoloReceiptBundle(bundle, image.bytes);
  assert.equal(report.integrity, 'record-and-pins');
  assert.equal(report.toolReplayed, false);
});

test('a bad bundle throws and cite returns no object', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  bundle.pack.byteSha256 = 'ab'.repeat(32);
  assert.throws(
    () => verifyKnoloReceiptBundle(bundle, image.bytes),
    /byte digest mismatch/
  );
  assert.throws(
    () => citeKnoloReceiptBundle(bundleBytes(bundle), image.bytes),
    /byte digest mismatch/
  );
  assert.throws(
    () => citeKnoloReceiptBundle(new TextEncoder().encode('{'), image.bytes),
    /invalid JSON/
  );
});

test('cite matches knolo receipt cite for the same bytes', async () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const bytes = bundleBytes(bundle);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-cite-'));
  const bundlePath = path.join(dir, 'refund.receipt.json');
  const imagePath = path.join(dir, 'skills.v5');
  await writeFile(bundlePath, bytes);
  await writeFile(imagePath, image.bytes);
  const cli = await runReceiptCli(['cite', bundlePath, '--pack', imagePath], {
    cwd: dir,
    core,
    print: () => {},
  });
  const answer = citeKnoloReceiptBundle(bytes, image.bytes);
  assert.deepEqual(answer, cli);
  assert.equal(
    answer.bundleSha256,
    `sha256-${sha256(await readFile(bundlePath))}`
  );
});

test('the helper module does not read files or spawn a process', async () => {
  const source = await readFile(
    path.resolve(here, '../dist/receipt_bundle.js'),
    'utf8'
  );
  assert.equal(source.includes('verifyKnoloReceiptBundleV1'), true);
  assert.equal(source.includes('node:fs'), false);
  assert.equal(source.includes('child_process'), false);
  assert.equal(source.includes('https:'), false);
});
