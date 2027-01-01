import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';
import * as tools from '../dist/index.js';

const { citeReceiptBundle, KnoloOpenClawService } = tools;

const caller = {
  agentId: 'desk',
  sessionId: 'private-session',
  runId: 'private-run',
};
const principal = 'pack:reader';
const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
};
const request = { query: 'refunds' };
const budget = 64 * 1024;

async function setup(t, overrides = {}, extraObjects = []) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-cited-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Refunds within 30 days. 退票'),
        meta: {},
      },
      ...extraObjects,
    ],
  });
  const mount = {
    id: 'support',
    path: path.join(dir, 'support.v5'),
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    agents: [caller.agentId],
    policyPath: path.join(dir, 'policy.json'),
    principal,
  };
  await writeFile(mount.path, image.bytes);
  await writeFile(mount.policyPath, JSON.stringify(policy));
  const config = {
    mounts: [mount],
    auditDir: path.join(dir, 'audit'),
    ...overrides,
  };
  const service = await KnoloOpenClawService.create(config);
  return { service, image, config, mount };
}

// Older stores drop the first receipt on rotation. Journal-backed stores
// archive it, so prune only that test receipt before checking the host copy.
async function checkRotationAndPrune(service, auditDir, firstId, secondId) {
  const files = await readdir(auditDir);
  const live = files.filter((name) => name.endsWith('.json'));
  assert.deepEqual(live, [secondId + '.json']);
  if (typeof tools.pruneArchivedReceipts === 'function') {
    assert.deepEqual(await readdir(path.join(auditDir, 'archive')), [
      firstId + '.json',
    ]);
    await service.verifyReceipt(firstId);
    await tools.pruneArchivedReceipts(auditDir, [firstId]);
    const report = await tools.verifyReceiptJournal(auditDir);
    assert.equal(report.ok, true);
    assert.deepEqual(report.pruned, [firstId]);
  } else {
    assert.deepEqual(files, live);
  }
  await assert.rejects(service.verifyReceipt(firstId), { code: 'NOT_FOUND' });
  await service.verifyReceipt(secondId);
}

test('a host can cite both searches after the first receipt is gone', async (t) => {
  const { service, image, config } = await setup(t, { maxAuditRecords: 1 });
  const [first, second] = await Promise.all([
    service.searchWithCitations(request, caller, budget),
    service.searchWithCitations({ query: 'missing' }, caller, budget),
  ]);
  assert.equal(first.result.hits.length, 1);
  assert.equal(second.result.hits.length, 0);
  await checkRotationAndPrune(
    service,
    config.auditDir,
    first.sources[0].receiptId,
    second.sources[0].receiptId
  );
  for (const { result, sources } of [first, second]) {
    assert.deepEqual(Object.keys(result).sort(), [
      'hits',
      'receipts',
      'version',
    ]);
    assert.equal(sources.length, 1);
    const { receiptId, imageId, bundle, answer } = sources[0];
    assert.equal(receiptId, result.receipts[0].receiptId);
    assert.equal(imageId, result.receipts[0].imageId);
    const raw = new TextDecoder().decode(bundle);
    for (const value of Object.values(caller)) assert.ok(!raw.includes(value));
    const parsed = JSON.parse(raw);
    assert.deepEqual(parsed.redacted, { caller: true });
    assert.ok(
      !('caller' in parsed.receipt) && !('recordDigest' in parsed.receipt)
    );
    assert.equal(parsed.receipt.receiptId, receiptId);
    assert.equal(
      parsed.receipt.query,
      result.hits.length ? 'refunds' : 'missing'
    );
    assert.equal(
      answer.bundleSha256,
      'sha256-' + createHash('sha256').update(bundle).digest('hex')
    );
    assert.equal(parsed.principal, principal);
    assert.deepEqual(parsed.policy, policy);
    assert.deepEqual(
      citeReceiptBundle(parsed, image.bytes, bundle).answer,
      answer
    );
  }
  const stored = JSON.parse(
    await readFile(
      path.join(config.auditDir, second.sources[0].receiptId + '.json'),
      'utf8'
    )
  );
  assert.deepEqual(stored.caller, caller);
  const { caller: _caller, recordDigest: _digest, ...redacted } = stored;
  assert.deepEqual(
    JSON.parse(new TextDecoder().decode(second.sources[0].bundle)).receipt,
    redacted
  );
});

test('one source per mount in search order, with a shared output budget', async (t) => {
  const { service, config, mount } = await setup(t);
  await service.reload({
    ...config,
    mounts: [mount, { ...mount, id: 'backup' }],
  });
  const q = { query: '手续费 refunds', imageIds: ['backup', 'support'] };
  const { result, sources } = await service.searchWithCitations(
    q,
    caller,
    budget
  );
  assert.deepEqual(
    sources.map((s) => s.imageId),
    q.imageIds
  );
  assert.deepEqual(
    sources.map((s) => s.receiptId),
    result.receipts.map((r) => r.receiptId)
  );
  assert.equal(result.receipts[0].match, 'partial');
  const one = Math.max(...sources.map((s) => s.bundle.byteLength)) + 100;
  await assert.rejects(
    service.searchWithCitations(q, caller, one),
    /maxBundleBytes/
  );
  const plain = await service.search(
    { ...q, maxBundleBytes: 1, sources: true },
    caller
  );
  assert.ok(!('sources' in plain));
  for (const r of plain.receipts) await service.verifyReceipt(r.receiptId);
});

test('a failed or cancelled search releases no portable output', async (t) => {
  const { service, config } = await setup(t);
  for (const n of [0, -1, NaN, 2.5, undefined, 16 * 1024 * 1024 + 1]) {
    await assert.rejects(
      service.searchWithCitations(request, caller, n),
      /maxBundleBytes/
    );
  }
  await assert.rejects(
    service.searchWithCitations(request, { agentId: 'other' }, budget),
    { code: 'ACCESS_DENIED' }
  );
  await assert.rejects(
    service.searchWithCitations(request, caller, budget, () => {
      throw new Error('cancelled');
    }),
    /cancelled/
  );
  await writeFile(config.auditDir, 'occupied');
  await assert.rejects(service.searchWithCitations(request, caller, budget), {
    code: 'AUDIT_UNAVAILABLE',
  });
});

test('UTF-8 bytes count toward the limit, even for a miss', async (t) => {
  const { service } = await setup(t);
  const q = { query: '备案条款'.repeat(24) };
  const { sources } = await service.searchWithCitations(q, caller, budget);
  const raw = new TextDecoder().decode(sources[0].bundle);
  // Leave ample slack for a different durationMs on the next search.
  const limit = raw.length + 100;
  assert.ok(limit < Buffer.byteLength(raw));
  await assert.rejects(
    service.searchWithCitations(q, caller, limit),
    /maxBundleBytes/
  );
  await service.verifyReceipt(sources[0].receiptId);
});

test('a host can choose the earlier search for the same passage after rotation', async (t) => {
  const { service, image, config } = await setup(t, { maxAuditRecords: 1 }, [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('Shipping on Fridays.'),
      meta: {},
    },
  ]);
  const pending = new Map();
  const shown = [];
  let remaining = budget;
  for (const query of ['refunds OR shipping', 'refunds']) {
    const { result, sources } = await service.searchWithCitations(
      { query },
      caller,
      remaining
    );
    shown.push(result);
    for (const source of sources) {
      pending.set(source.receiptId, source);
      remaining -= source.bundle.byteLength;
    }
  }

  assert.deepEqual(
    shown.map((result) => result.hits.length),
    [2, 1]
  );
  const later = shown[1].hits[0];
  const earlier = shown[0].hits.find((hit) => hit.objectId === later.objectId);
  assert.ok(earlier);
  assert.equal(earlier.start, later.start);
  assert.equal(earlier.end, later.end);
  assert.equal(earlier.excerpt, later.excerpt);
  assert.notEqual(earlier.planRoot, later.planRoot);
  assert.notEqual(earlier.receiptId, later.receiptId);
  await checkRotationAndPrune(
    service,
    config.auditDir,
    earlier.receiptId,
    later.receiptId
  );

  const { bundle, answer } = pending.get(earlier.receiptId);
  pending.clear();
  const data = JSON.parse(new TextDecoder().decode(bundle));
  const cited = citeReceiptBundle(data, image.bytes, bundle);
  assert.equal(cited.report.receiptId, earlier.receiptId);
  assert.deepEqual(cited.answer, answer);
  assert.equal(data.receipt.query, 'refunds OR shipping');
  assert.equal(data.receipt.returned.length, 2);
});
