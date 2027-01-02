import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import fs, {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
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

async function kiteAuditFixture(t, method) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-kite-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const image = imageWith('The library offers Saturday pickup.');
  const mount = {
    id: 'library',
    path: path.join(root, 'library.knolo'),
    sha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    policyPath: path.join(root, 'policy.json'),
    agents: ['reader'],
    principal: 'box:reader',
    kite: true,
  };
  await writeFile(mount.path, image.bytes);
  await writeFile(mount.policyPath, JSON.stringify(policy));
  const auditDir = path.join(root, 'original');
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [mount],
    maxAuditRecords: 2,
  });
  const caller = { agentId: 'reader' };
  const request = {
    mountId: mount.id,
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Is Saturday pickup available?',
      obligations: [
        { id: 'hours', kind: 'authority', term: 'Saturday pickup' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'Saturday pickup',
      support: ['hours'],
      oppose: [],
      require: [],
      conflicts: [],
      completeness: [],
    },
  };
  const first = await service.evaluateKite(request, caller);
  assert.ok(first.certificate);
  const run = (mountId) =>
    method === 'evaluateKite'
      ? service.evaluateKite({ ...request, mountId }, caller)
      : service.verifyKite(
          { ...request, mountId, certificate: first.certificate },
          caller
        );
  const reload = (settings, id = 'branch') =>
    service.reload({
      auditDir,
      mounts: [{ ...mount, id }],
      ...settings,
    });
  const reloadDuringRead = (settings) => {
    const original = fs.readFile;
    const read = t.mock.method(fs, 'readFile', async (...args) => {
      const bytes = await original(...args);
      if (args[0] === mount.path) {
        restore();
        await reload(settings);
      }
      return bytes;
    });
    const restore = () => {
      read.mock.restore();
      syncBuiltinESMExports();
    };
    t.after(restore);
    syncBuiltinESMExports();
  };
  return { auditDir, first, run, reload, reloadDuringRead };
}

async function evidenceFiles(dir) {
  return (await readdir(dir))
    .filter((name) => name.startsWith('er_') && name.endsWith('.json'))
    .sort();
}

test('KITE receipts switch directories on reload between calls', async (t) => {
  const { auditDir, first, run, reload } = await kiteAuditFixture(
    t,
    'verifyKite'
  );
  const replacement = path.join(auditDir, '..', 'replacement');
  await reload({ auditDir: replacement });
  const later = await run('branch');
  assert.equal(later.ok, true);
  assert.deepEqual(await evidenceFiles(auditDir), [`${first.receiptId}.json`]);
  assert.deepEqual(await evidenceFiles(replacement), [
    `${later.receiptId}.json`,
  ]);
});

for (const method of ['evaluateKite', 'verifyKite']) {
  test(`KITE receipts keep the audit directory during ${method}`, async (t) => {
    const { auditDir, first, run, reloadDuringRead } = await kiteAuditFixture(
      t,
      method
    );
    const replacement = path.join(auditDir, '..', 'replacement');
    reloadDuringRead({ auditDir: replacement });
    const second = await run('library');
    assert.equal(second.invarianceRoot, first.invarianceRoot);
    const later = await run('branch');
    assert.deepEqual(await evidenceFiles(replacement), [
      `${later.receiptId}.json`,
    ]);
    const saved = JSON.parse(
      await readFile(path.join(auditDir, `${second.receiptId}.json`), 'utf8')
    );
    assert.equal(saved.imageId, 'library');
    assert.equal(saved.outcome.roots.invarianceRoot, first.invarianceRoot);
  });

  for (const limit of ['maxAuditRecords', 'maxAuditBytes']) {
    test(`KITE receipts still evict when ${limit} increases during ${method}`, async (t) => {
      const { auditDir, first, run, reload, reloadDuringRead } =
        await kiteAuditFixture(t, method);
      const seed = await readFile(
        path.join(auditDir, `${first.receiptId}.json`)
      );
      // Leave room for either receipt shape, but not two receipts.
      const budget =
        limit === 'maxAuditRecords' ? 1 : Math.floor(seed.length * 1.5);
      await reload({ [limit]: budget }, 'library');
      reloadDuringRead({ [limit]: budget * 2 });
      const second = await run('library');
      assert.deepEqual(await evidenceFiles(auditDir), [
        `${second.receiptId}.json`,
      ]);
      const later = await run('branch');
      assert.deepEqual(
        await evidenceFiles(auditDir),
        [`${second.receiptId}.json`, `${later.receiptId}.json`].sort()
      );
    });
  }

  test(`KITE receipts keep maxAuditRecords during ${method}`, async (t) => {
    const { auditDir, first, run, reloadDuringRead } = await kiteAuditFixture(
      t,
      method
    );
    reloadDuringRead({ maxAuditRecords: 1 });
    const second = await run('library');
    assert.deepEqual(
      await evidenceFiles(auditDir),
      [`${first.receiptId}.json`, `${second.receiptId}.json`].sort()
    );
    const later = await run('branch');
    assert.deepEqual(await evidenceFiles(auditDir), [
      `${later.receiptId}.json`,
    ]);
  });

  test(`KITE receipts keep maxAuditBytes during ${method}`, async (t) => {
    const { auditDir, first, run, reloadDuringRead } = await kiteAuditFixture(
      t,
      method
    );
    reloadDuringRead({ maxAuditBytes: 1 });
    const second = await run('library');
    assert.equal(second.invarianceRoot, first.invarianceRoot);
    await assert.rejects(run('branch'), {
      code: 'AUDIT_UNAVAILABLE',
      message: /maxAuditBytes/,
    });
    assert.deepEqual(
      await evidenceFiles(auditDir),
      [`${first.receiptId}.json`, `${second.receiptId}.json`].sort()
    );
  });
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

test('buildVerifiedAnswer requires own pack and pin properties (ignores prototype inheritance)', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);

  // Inherited bundle.pack must not be accepted when own pack is absent.
  const inheritedBundle = Object.assign(Object.create({ pack: bundle.pack }), {
    ...bundle,
  });
  delete inheritedBundle.pack;
  const rawWithoutPack = rawBytes({ ...inheritedBundle });
  assert.throws(
    () => buildVerifiedAnswer(inheritedBundle, rawWithoutPack),
    /must be an object with a pack/
  );

  // Inherited pack.byteSha256 / pack.stateRoot must not satisfy pin checks.
  const inheritedPinPack = Object.create({
    byteSha256: bundle.pack.byteSha256,
    stateRoot: bundle.pack.stateRoot,
  });
  const bundleWithInheritedPins = { ...bundle, pack: inheritedPinPack };
  const rawEmptyPack = rawBytes({ ...bundle, pack: {} });
  assert.throws(
    () => buildVerifiedAnswer(bundleWithInheritedPins, rawEmptyPack),
    /pack pin is invalid/
  );

  // Inherited pack.reference must never be smuggled into answer.pack.reference.
  const inheritedRefPack = Object.assign(
    Object.create({ reference: 'evil/pkg@1.0.0' }),
    {
      byteSha256: bundle.pack.byteSha256,
      stateRoot: bundle.pack.stateRoot,
    }
  );
  const bundleWithInheritedRef = { ...bundle, pack: inheritedRefPack };
  const rawClean = rawBytes({
    ...bundle,
    pack: {
      byteSha256: bundle.pack.byteSha256,
      stateRoot: bundle.pack.stateRoot,
    },
  });
  const answer = buildVerifiedAnswer(bundleWithInheritedRef, rawClean);
  assert.equal('reference' in answer.pack, false);
  assert.equal(answer.bundleSha256, `sha256-${sha256(rawClean)}`);
});

test('buildVerifiedAnswer rejects oversized raw receipt bundle payloads', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const oversized = new Uint8Array(16 * 1024 * 1024 + 1);
  assert.throws(
    () => buildVerifiedAnswer(bundle, oversized),
    /exceeds 16777216 bytes/
  );
});
