import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '@knolo/core';

import {
  KNOLO_VERIFIED_ANSWER_VERSION,
  KnoloOpenClawService,
  buildVerifiedAnswer,
  citeReceiptBundle,
} from '../dist/index.js';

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

function imageWith(text) {
  return createKnowledgeImageV5({
    actor: 'tools-receipt-test',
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

function rawBytes(bundle) {
  return new TextEncoder().encode(JSON.stringify(bundle));
}

for (const kind of ['query', 'evidence']) {
  for (const failure of ['snapshot rejection', 'rename failure']) {
    test(`${kind} receipt removes its staging file after ${failure}`, async (t) => {
      const root = await mkdtemp(
        path.join(os.tmpdir(), 'knolo-audit-staging-')
      );
      t.after(() => rm(root, { recursive: true, force: true }));
      const image = imageWith('billing note and shipping note');
      const imagePath = path.join(root, 'pack.knolo');
      const policyPath = path.join(root, 'policy.json');
      const auditDir = path.join(root, 'audit');
      await writeFile(imagePath, image.bytes);
      await writeFile(policyPath, JSON.stringify(policy));
      const service = await KnoloOpenClawService.create({
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: imagePath,
            sha256: sha256(image.bytes),
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['mcp'],
            principal: 'box:reader',
          },
        ],
      });
      const caller = { agentId: 'mcp' };
      const first = await service.search({ query: 'billing' }, caller);
      const originalFiles = await readdir(auditDir);
      const originalBytes = await readFile(
        path.join(auditDir, originalFiles[0])
      );
      let sawStaging = false;
      let blocker;
      const assertCurrent = () => {
        const staging = readdirSync(auditDir).find((file) =>
          file.endsWith('.tmp')
        );
        if (staging) {
          sawStaging = true;
          if (failure === 'snapshot rejection') {
            throw new Error('synthetic snapshot change after staging');
          }
          const receipt = JSON.parse(
            readFileSync(path.join(auditDir, staging), 'utf8')
          );
          blocker = `${receipt.receiptId}.json`;
          mkdirSync(path.join(auditDir, blocker));
        }
      };
      await assert.rejects(
        () =>
          kind === 'query'
            ? service.search({ query: 'billing' }, caller, assertCurrent)
            : service.writeEvidenceReceipt(
                {
                  imageId: 'skills',
                  byteSha256: sha256(image.bytes),
                  stateRoot: image.stateRoot,
                  caller,
                  tool: 'knolo_kar_verify',
                  graphSha256: null,
                  outcome: { ok: true },
                },
                assertCurrent
              ),
        { code: 'AUDIT_UNAVAILABLE' }
      );
      assert.equal(sawStaging, true);
      assert.deepEqual(
        (await readdir(auditDir)).sort(),
        [...originalFiles, ...(blocker ? [blocker] : [])].sort()
      );
      assert.deepEqual(
        await readFile(path.join(auditDir, originalFiles[0])),
        originalBytes
      );
      const recovered = await service.search({ query: 'billing' }, caller);
      assert.equal((await readdir(auditDir)).length, 2 + (blocker ? 1 : 0));
      await service.verifyReceipt(first.receipts[0].receiptId);
      await service.verifyReceipt(recovered.receipts[0].receiptId);
    });
  }
}

test('citeReceiptBundle returns the core report and a pinned answer', () => {
  const image = imageWith('billing note and shipping note');
  const bundle = queryBundle(image);
  const raw = rawBytes(bundle);

  const { report, answer } = citeReceiptBundle(bundle, image.bytes, raw);

  // Same verdict the core verifier produces.
  const direct = verifyKnoloReceiptBundleV1(bundle, image.bytes);
  assert.deepEqual(report, direct);
  assert.equal(report.ok, true);

  // Answer matches what `knolo receipt cite` prints.
  assert.equal(answer.version, KNOLO_VERIFIED_ANSWER_VERSION);
  assert.equal(answer.bundleSha256, `sha256-${sha256(raw)}`);
  assert.equal(answer.pack.byteSha256, bundle.pack.byteSha256);
  assert.equal(answer.pack.stateRoot, bundle.pack.stateRoot);
  assert.equal(answer.pack.reference, 'hiveforensicsai/refund-notes@1.0.0');
});

test('buildVerifiedAnswer omits reference when the pack has none', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  delete bundle.pack.reference;
  const answer = buildVerifiedAnswer(bundle, rawBytes(bundle));
  assert.equal('reference' in answer.pack, false);
  assert.equal(answer.version, 'knolo-verified-answer-v1');
});

test('citeReceiptBundle rejects a bundle whose image does not match', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const other = imageWith('a different pack');
  assert.throws(() => citeReceiptBundle(bundle, other.bytes, rawBytes(bundle)));
});

test('bundleSha256 tracks the raw bytes, not the parsed object', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  // Pretty-printed raw bytes hash differently than compact JSON, and both are
  // valid: the answer pins whatever bytes the caller actually read.
  const compact = new TextEncoder().encode(JSON.stringify(bundle));
  const pretty = new TextEncoder().encode(JSON.stringify(bundle, null, 2));
  const a = buildVerifiedAnswer(bundle, compact);
  const b = buildVerifiedAnswer(bundle, pretty);
  assert.notEqual(a.bundleSha256, b.bundleSha256);
  assert.equal(a.bundleSha256, `sha256-${sha256(compact)}`);
  assert.equal(b.bundleSha256, `sha256-${sha256(pretty)}`);
});

test('citeReceiptBundle rejects tampered rawBundle bytes that differ from the verified bundle', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const forged = structuredClone(bundle);
  forged.receipt.query = 'FROM chunk SEARCH "refunds" LIMIT 5';

  assert.throws(
    () => citeReceiptBundle(bundle, image.bytes, rawBytes(forged)),
    /do not match/
  );
  assert.throws(
    () => buildVerifiedAnswer(bundle, rawBytes(forged)),
    /do not match/
  );
});

test('citeReceiptBundle rejects rawBundle with injected extra fields or non-JSON bytes', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const withExtra = { ...bundle, extra: 'unverified' };

  assert.throws(
    () => citeReceiptBundle(bundle, image.bytes, rawBytes(withExtra)),
    /do not match/
  );
  assert.throws(
    () =>
      citeReceiptBundle(
        bundle,
        image.bytes,
        new TextEncoder().encode('not json')
      ),
    /not valid UTF-8 JSON/
  );
  assert.throws(
    () =>
      citeReceiptBundle(
        bundle,
        image.bytes,
        new Uint8Array([0xff, 0xfe, 0x00])
      ),
    /not valid UTF-8 JSON/
  );
  assert.throws(
    () => citeReceiptBundle(bundle, image.bytes, undefined),
    /Uint8Array or ArrayBuffer/
  );
  assert.throws(
    () => citeReceiptBundle(bundle, image.bytes, null),
    /Uint8Array or ArrayBuffer/
  );
});

test('citeReceiptBundle accepts UTF-8 BOM, ArrayBuffer, and sliced Uint8Array views', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const jsonBytes = rawBytes(bundle);

  // UTF-8 BOM prefix (common on Windows): parses cleanly, hashes exact on-disk bytes.
  const bomBytes = new Uint8Array(3 + jsonBytes.length);
  bomBytes.set([0xef, 0xbb, 0xbf], 0);
  bomBytes.set(jsonBytes, 3);
  const bomCited = citeReceiptBundle(bundle, image.bytes, bomBytes);
  assert.equal(bomCited.answer.bundleSha256, `sha256-${sha256(bomBytes)}`);

  // Plain ArrayBuffer input.
  const arrayBuf = jsonBytes.buffer.slice(
    jsonBytes.byteOffset,
    jsonBytes.byteOffset + jsonBytes.byteLength
  );
  const bufCited = citeReceiptBundle(bundle, image.bytes, arrayBuf);
  assert.equal(bufCited.answer.bundleSha256, `sha256-${sha256(jsonBytes)}`);

  // Subarray with non-zero byteOffset hashes only the slice.
  const padded = new Uint8Array(jsonBytes.length + 8);
  padded.fill(0x20);
  padded.set(jsonBytes, 4);
  const view = padded.subarray(4, 4 + jsonBytes.length);
  const viewCited = citeReceiptBundle(bundle, image.bytes, view);
  assert.equal(viewCited.answer.bundleSha256, `sha256-${sha256(jsonBytes)}`);
});

test('buildVerifiedAnswer rejects malformed pack pins and reference', () => {
  const image = imageWith('billing note');

  const badSha = queryBundle(image);
  badSha.pack.byteSha256 = 'not-a-sha256';
  assert.throws(
    () => buildVerifiedAnswer(badSha, rawBytes(badSha)),
    /pack pin is invalid/
  );

  const badRoot = queryBundle(image);
  badRoot.pack.stateRoot = 'bad-root';
  assert.throws(
    () => buildVerifiedAnswer(badRoot, rawBytes(badRoot)),
    /pack pin is invalid/
  );

  const badRef = queryBundle(image);
  badRef.pack.reference = 'not a valid ref';
  assert.throws(
    () => buildVerifiedAnswer(badRef, rawBytes(badRef)),
    /pack reference is invalid/
  );
});

test('buildVerifiedAnswer accepts reordered keys and explicit undefined reference', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  bundle.pack.reference = undefined;
  const reordered = {
    receipt: bundle.receipt,
    redacted: bundle.redacted,
    policy: bundle.policy,
    principal: bundle.principal,
    pack: {
      stateRoot: bundle.pack.stateRoot,
      byteSha256: bundle.pack.byteSha256,
    },
    type: bundle.type,
    version: bundle.version,
  };
  const raw = rawBytes(reordered);
  const answer = buildVerifiedAnswer(bundle, raw);
  assert.equal(answer.bundleSha256, `sha256-${sha256(raw)}`);
  assert.equal('reference' in answer.pack, false);
});

test('citeReceiptBundle and buildVerifiedAnswer reject duplicate JSON keys in rawBundle', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const canonicalJson = JSON.stringify(bundle);

  // Duplicate key inside pack (forged byteSha256 shadowed by real byteSha256).
  const dupPack = canonicalJson.replace(
    `"byteSha256":"${bundle.pack.byteSha256}"`,
    `"byteSha256":"${'0'.repeat(64)}","byteSha256":"${bundle.pack.byteSha256}"`
  );
  assert.throws(
    () =>
      citeReceiptBundle(bundle, image.bytes, new TextEncoder().encode(dupPack)),
    /duplicate JSON keys/
  );
  assert.throws(
    () => buildVerifiedAnswer(bundle, new TextEncoder().encode(dupPack)),
    /duplicate JSON keys/
  );

  // Duplicate key via Unicode escape alias ("\u0062yteSha256" vs "byteSha256").
  const dupUnicode = canonicalJson.replace(
    `"byteSha256":"${bundle.pack.byteSha256}"`,
    `"\\u0062yteSha256":"${'0'.repeat(64)}","byteSha256":"${bundle.pack.byteSha256}"`
  );
  assert.throws(
    () =>
      citeReceiptBundle(
        bundle,
        image.bytes,
        new TextEncoder().encode(dupUnicode)
      ),
    /duplicate JSON keys/
  );

  // Duplicate key inside nested receipt object.
  const dupReceipt = canonicalJson.replace(
    `"query":${JSON.stringify(bundle.receipt.query)}`,
    `"query":"forged query","query":${JSON.stringify(bundle.receipt.query)}`
  );
  assert.throws(
    () => buildVerifiedAnswer(bundle, new TextEncoder().encode(dupReceipt)),
    /duplicate JSON keys/
  );
});

test('buildVerifiedAnswer rejects oversized rawBundle and deeply nested JSON before parser overflow', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);

  // Oversized buffer (> 16 MiB) fails closed immediately.
  const oversized = new Uint8Array(16 * 1024 * 1024 + 1);
  oversized.fill(0x20);
  assert.throws(
    () => buildVerifiedAnswer(bundle, oversized),
    /maximum byte size/
  );

  // 20,000 nested arrays would stack-overflow JSON.parse without a pre-parse depth guard.
  const deepArrays = new TextEncoder().encode(
    `${'['.repeat(20_000)}${']'.repeat(20_000)}`
  );
  assert.throws(
    () => buildVerifiedAnswer(bundle, deepArrays),
    /maximum nesting depth/
  );

  // 70 nested objects exceed MAX_JSON_DEPTH (64).
  const deepObjects = new TextEncoder().encode(
    `${'{"a":'.repeat(70)}{}${'}'.repeat(70)}`
  );
  assert.throws(
    () => buildVerifiedAnswer(bundle, deepObjects),
    /maximum nesting depth/
  );
});

test('buildVerifiedAnswer rejects non-plain objects that masquerade as empty records', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);

  for (const nonPlain of [
    new Date('2026-12-01T00:00:00.000Z'),
    new Map([['a', 1]]),
    new Set(['x']),
    /billing/u,
  ]) {
    const mutated = structuredClone(bundle);
    mutated.receipt.nonPlain = nonPlain;
    const rawWithEmptyObject = structuredClone(bundle);
    rawWithEmptyObject.receipt.nonPlain = {};
    assert.throws(
      () => buildVerifiedAnswer(mutated, rawBytes(rawWithEmptyObject)),
      /do not match/
    );
  }
});

test('buildVerifiedAnswer enforces bundle version, type, receipt object, pack fields, and control-char-free references', () => {
  const image = imageWith('billing note');

  const wrongVersion = queryBundle(image);
  wrongVersion.version = 'knolo-receipt-bundle-v2';
  assert.throws(
    () => buildVerifiedAnswer(wrongVersion, rawBytes(wrongVersion)),
    /version is unsupported/
  );

  const wrongType = queryBundle(image);
  wrongType.type = 'unknown-receipt-v1';
  assert.throws(
    () => buildVerifiedAnswer(wrongType, rawBytes(wrongType)),
    /type is unsupported/
  );

  const nonObjectReceipt = queryBundle(image);
  nonObjectReceipt.receipt = [];
  assert.throws(
    () => buildVerifiedAnswer(nonObjectReceipt, rawBytes(nonObjectReceipt)),
    /receipt must be an object/
  );

  const extraPackField = queryBundle(image);
  extraPackField.pack.extra = 'smuggled';
  assert.throws(
    () => buildVerifiedAnswer(extraPackField, rawBytes(extraPackField)),
    /unknown field extra/
  );

  for (const badRef of [
    'hiveforensicsai/refund-notes@1.0.0\u0000',
    'hiveforensicsai/refund-notes@1.0.0\x1b[31m',
    'hiveforensicsai/refund-notes@1.0.0\u007f',
  ]) {
    const ctrlRef = queryBundle(image);
    ctrlRef.pack.reference = badRef;
    assert.throws(
      () => buildVerifiedAnswer(ctrlRef, rawBytes(ctrlRef)),
      /pack reference is invalid/
    );
  }

  // Null-prototype plain object bundle is accepted cleanly.
  const bundle = queryBundle(image);
  const raw = rawBytes(bundle);
  const nullProto = Object.assign(Object.create(null), bundle);
  const answer = buildVerifiedAnswer(nullProto, raw);
  assert.equal(answer.bundleSha256, `sha256-${sha256(raw)}`);
});
