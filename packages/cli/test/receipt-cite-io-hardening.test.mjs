import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as core from '@knolo/core';
import { runReceiptCli } from '../bin/receipt.mjs';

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
    {
      effect: 'allow',
      action: 'read',
      principal: 'box:reader',
      kind: 'chunk',
    },
  ],
};

function createSignedBundleFixture(dir) {
  const image = core.createKnowledgeImageV5({
    actor: 'receipt-cite-hardening',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('billing note'),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
  const imagePath = path.join(dir, 'skills.v5');
  writeFileSync(imagePath, image.bytes);

  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';
  const queryResult = core.queryKnowledgeImageV5(image, expression);
  const authorization = core.evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const hit = authorization.allowedHits[0];
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  const receiptBody = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256,
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: 'run-1' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 4,
    queryResult,
    authorization,
    returned: hit ? [{ objectId: hit.objectId, start: 0, end: 7 }] : [],
  };
  const receipt = {
    ...receiptBody,
    recordDigest: core.digestDomain(
      'openclaw-query-receipt',
      core.canonicalCbor(receiptBody)
    ),
  };
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: receipt.version,
    pack: {
      byteSha256,
      stateRoot: image.stateRoot,
      reference: 'acme/docs@1.0.0-MARKER',
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt,
  };
  return { imagePath, bundle };
}

test('receipt cite fails closed on invalid UTF-8 bytes, rejects directories and oversized bundles, and hashes valid BOM bundles', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-cite-io-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { imagePath, bundle } = createSignedBundleFixture(dir);

  // 1. Invalid UTF-8 bytes inside pack.reference would be silently replaced with
  // U+FFFD by Buffer.toString('utf8') and accepted as a verified citation.
  const serialized = JSON.stringify(bundle);
  const marker = '1.0.0-MARKER';
  const markerIndex = serialized.indexOf(marker);
  assert.ok(markerIndex > 0);
  const badUtf8BundlePath = path.join(dir, 'bad-utf8.receipt.json');
  const badUtf8Bytes = Buffer.concat([
    Buffer.from(serialized.slice(0, markerIndex), 'utf8'),
    Buffer.from('1.0.0-', 'utf8'),
    Buffer.from([0xff, 0xfe]),
    Buffer.from(serialized.slice(markerIndex + marker.length), 'utf8'),
  ]);
  writeFileSync(badUtf8BundlePath, badUtf8Bytes);

  await assert.rejects(
    () =>
      runReceiptCli(['cite', badUtf8BundlePath, '--pack', imagePath], {
        cwd: dir,
        core,
        print: () => {},
      }),
    /Receipt bundle is not valid UTF-8/
  );

  // 2. Passing a directory as the receipt bundle must fail with a regular-file diagnostic.
  await assert.rejects(
    () =>
      runReceiptCli(['cite', dir, '--pack', imagePath], {
        cwd: dir,
        core,
        print: () => {},
      }),
    /Receipt bundle must be a regular file/
  );

  // 3. Passing a bundle exceeding MAX_JSON_BYTES (32 MiB) must fail closed before reading unbounded data.
  const oversizedBundlePath = path.join(dir, 'oversized.receipt.json');
  writeFileSync(oversizedBundlePath, '');
  truncateSync(oversizedBundlePath, 32 * 1024 * 1024 + 1);
  await assert.rejects(
    () =>
      runReceiptCli(['cite', oversizedBundlePath, '--pack', imagePath], {
        cwd: dir,
        core,
        print: () => {},
      }),
    /Receipt bundle is larger than 33554432 bytes/
  );

  // 4. Valid UTF-8 BOM bundles still succeed and hash exact on-disk bytes.
  const bomBundlePath = path.join(dir, 'bom.receipt.json');
  const bomBytes = Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from(serialized, 'utf8'),
  ]);
  writeFileSync(bomBundlePath, bomBytes);
  const answer = await runReceiptCli(
    ['cite', bomBundlePath, '--pack', imagePath],
    {
      cwd: dir,
      core,
      print: () => {},
    }
  );
  assert.equal(answer.version, 'knolo-verified-answer-v1');
  assert.equal(
    answer.bundleSha256,
    `sha256-${createHash('sha256').update(bomBytes).digest('hex')}`
  );
  assert.equal(answer.pack.reference, 'acme/docs@1.0.0-MARKER');
});
