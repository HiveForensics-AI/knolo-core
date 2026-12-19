import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

const reader = { agentId: 'reader', sessionId: 'private-session' };
const request = {
  baselineImageId: 'old',
  candidateImageId: 'new',
  query: 'annual refunds',
};

async function fixture(t, options = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-compare-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir);

  async function mount(id, chunks, agents, effect, principal = 'support') {
    const policy = {
      version: 1,
      default: 'deny',
      rules: ['query', 'read'].map((action) => ({
        action,
        effect,
        principal,
        kind: 'chunk',
      })),
    };
    const image = createKnowledgeImageV5({
      policy,
      objects: chunks.map((text) => ({
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: {},
      })),
    });
    const file = path.join(root, id + '.v5');
    const policyPath = file + '.json';
    await writeFile(file, image.bytes);
    await writeFile(policyPath, JSON.stringify(policy));
    return {
      id,
      path: file,
      policyPath,
      agents,
      principal,
      stateRoot: image.stateRoot,
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
    };
  }

  const shared = 'Annual refunds for annual members. Internal note.';
  const mounts = [
    await mount(
      'old',
      [shared, 'Annual refunds and cancellations.'],
      ['reader'],
      'allow'
    ),
    await mount(
      'new',
      [shared, 'New monthly refunds process.'],
      options.agents ?? ['reader'],
      options.effect ?? 'allow',
      options.candidatePrincipal
    ),
  ];
  const service = await KnoloOpenClawService.create({
    mounts,
    auditDir,
    maxAuditRecords: options.maxAuditRecords,
  });
  return { service, auditDir, mounts, root };
}

test('compares returned ranks and supplies two replayable receipts without query or text', async (t) => {
  const { service, root } = await fixture(t);
  const query = 'refunds';
  const report = await service.compareSearch({ ...request, query }, reader);
  const baseline = await service.search({ imageIds: ['old'], query }, reader);
  const candidate = await service.search({ imageIds: ['new'], query }, reader);
  assert.equal(report.baseline.hitCount, 2);
  assert.equal(report.candidate.hitCount, 2);
  assert.equal(report.lostAllHits, false);
  assert.equal(report.fellBackToPartial, false);
  assert.equal(report.samePolicy, true);
  assert.equal(report.samePrincipal, true);
  assert.equal(report.ranks.length, 3);
  for (const [side, reference] of [
    ['baseline', baseline],
    ['candidate', candidate],
  ]) {
    const { receiptId, ...roots } = reference.receipts[0];
    assert.notEqual(report[side].receiptId, receiptId);
    assert.deepEqual(report[side], {
      ...roots,
      receiptId: report[side].receiptId,
      hitCount: reference.hits.length,
    });
    await service.verifyReceipt(report[side].receiptId);
    const key = side + 'Rank';
    const ranked = report.ranks
      .filter((row) => row[key] !== null)
      .sort((a, b) => a[key] - b[key])
      .map((row) => [row.objectId, row[key]]);
    assert.deepEqual(
      ranked,
      reference.hits.map((hit, i) => [hit.objectId, i + 1])
    );
  }
  const text = JSON.stringify(report);
  assert.ok(!text.includes(root));
  assert.doesNotMatch(
    text,
    /refunds|Internal note|private-session|excerpt|support/
  );
});

test('gives each mount its own limit, including when both return the same top hit', async (t) => {
  const { service } = await fixture(t);
  const report = await service.compareSearch({ ...request, limit: 1 }, reader);
  assert.equal(report.baseline.hitCount, 1);
  assert.equal(report.candidate.hitCount, 1);
  assert.equal(report.ranks.length, 1);
  assert.equal(report.ranks[0].baselineRank, 1);
  assert.equal(report.ranks[0].candidateRank, 1);
});

test('distinguishes partial matches, complete loss, gains and two empty searches', async (t) => {
  const { service } = await fixture(t);
  const run = (query) => service.compareSearch({ ...request, query }, reader);
  const partial = await run('refunds cancellations');
  assert.equal(partial.baseline.match, 'all');
  assert.equal(partial.candidate.match, 'partial');
  assert.equal(partial.fellBackToPartial, true);
  assert.equal(partial.lostAllHits, false);
  const lost = await run('cancellations');
  assert.equal(lost.lostAllHits, true);
  assert.equal(lost.ranks[0].candidateRank, null);
  const added = await run('monthly');
  assert.equal(added.ranks[0].baselineRank, null);
  assert.equal(added.lostAllHits, false);
  const empty = await run('absent');
  assert.deepEqual(empty.ranks, []);
  assert.equal(empty.lostAllHits, false);
  assert.equal(empty.fellBackToPartial, false);
});

test('checks both audiences and query policies before the first write', async (t) => {
  for (const options of [{ agents: ['other'] }, { effect: 'deny' }]) {
    const { service, auditDir } = await fixture(t, options);
    await assert.rejects(service.compareSearch(request, reader), {
      code: 'ACCESS_DENIED',
    });
    assert.deepEqual(await readdir(auditDir), []);
  }
});

test('rejects ambiguous inputs and budgets too small for a receipt pair', async (t) => {
  const { service, auditDir } = await fixture(t);
  for (const bad of [
    { candidateImageId: 'old' },
    { query: ' ' },
    { limit: 0 },
    { limit: 1001 },
  ]) {
    await assert.rejects(
      service.compareSearch({ ...request, ...bad }, reader),
      { code: 'QUERY_INVALID' }
    );
  }
  assert.deepEqual(await readdir(auditDir), []);
  const small = await fixture(t, { maxAuditRecords: 1 });
  await assert.rejects(small.service.compareSearch(request, reader), {
    code: 'AUDIT_UNAVAILABLE',
  });
  assert.deepEqual(await readdir(small.auditDir), []);
});

test('does not report a comparison if a pinned file has changed since load', async (t) => {
  const { service, mounts } = await fixture(t);
  await writeFile(mounts[1].path, 'replaced');
  await assert.rejects(service.compareSearch(request, reader), {
    code: 'IMAGE_INVALID',
  });
});

test('does not combine results across a reload even at the same roots', async (t) => {
  const { service } = await fixture(t);
  const search = service.search.bind(service);
  service.search = async (...args) => {
    const result = await search(...args);
    await service.reload();
    return result;
  };
  await assert.rejects(service.compareSearch(request, reader), {
    code: 'STATE_ROOT_MISMATCH',
  });
});

test('flags a principal and policy change even when the same object ranks first', async (t) => {
  const { service } = await fixture(t, { candidatePrincipal: 'reviewer' });
  const report = await service.compareSearch({ ...request, limit: 1 }, reader);
  assert.equal(report.samePolicy, false);
  assert.equal(report.samePrincipal, false);
  assert.equal(report.ranks.length, 1);
  assert.doesNotMatch(JSON.stringify(report), /reviewer/);
});

test('detects when the second write evicts the first record on bytes alone', async (t) => {
  const { service, mounts, auditDir } = await fixture(t);
  // Measure real records to avoid coupling this test to the serialized format.
  await service.compareSearch(request, reader);
  const sizes = await Promise.all(
    (await readdir(auditDir)).map(
      async (file) => (await stat(path.join(auditDir, file))).size
    )
  );
  assert.equal(sizes.length, 2);
  const maxAuditBytes = Math.max(...sizes) + 100;
  assert.ok(maxAuditBytes < sizes[0] + sizes[1]);
  await service.reload({ mounts, auditDir, maxAuditBytes });
  await assert.rejects(service.compareSearch(request, reader), {
    code: 'NOT_FOUND',
  });
  assert.equal((await readdir(auditDir)).length, 1);
});
