import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as core from '@knolo/core';
import { citeReceiptBundle } from '@knolo/tools';
import { runReceiptCli } from '../../packages/cli/bin/receipt.mjs';
import { search } from './hosts.mjs';
import { preflight } from './preflight.mjs';
import { config, raw, review } from './windows.mjs';

const [skills] = config.mounts;
const alias = { ...skills, id: 'same-content' };
const [, why, command] = JSON.parse(raw).receipt.returned;
const ready = { ...config, maxHits: 3, maxExcerptBytes: 313 };
const task = {
  ...review,
  probe: undefined,
  need: [
    { ...why, start: 197, byRank: 2 },
    { ...command, start: 155, end: 244, byRank: 3 },
  ],
};

function otherMount(id, dir, pin, name, principal) {
  const path = (file) =>
    fileURLToPath(new URL('../' + dir + '/' + file, import.meta.url));
  const data = JSON.parse(readFileSync(path(pin)));
  const { stateRoot, byteSha256, sha256 } = data.pack ?? data;
  return {
    id,
    path: path(name),
    policyPath: path('policy.json'),
    principal,
    agents: skills.agents,
    stateRoot,
    sha256: byteSha256 ?? sha256,
  };
}

const eu = otherMount(
  'eu',
  'eu-ai-act-engineering-readiness-pack/verification',
  'search.cite.json',
  'skills.v5',
  'box:reader'
);
const empty = otherMount(
  'empty',
  'glama',
  'pins.json',
  'demo.v5',
  'mcp:reader'
);

function verifySources(mounts, sources, evidence) {
  assert.equal(Object.keys(evidence).length, sources.length);
  for (const source of sources) {
    const bytes = evidence[source.evidence];
    const bundle = JSON.parse(bytes);
    const mount = mounts.find((m) => m.id === source.imageId);
    const verified = citeReceiptBundle(bundle, readFileSync(mount.path), bytes);
    assert.equal(verified.report.redactedCaller, true);
    assert.equal(verified.answer.bundleSha256, source.bundleSha256);
    assert.equal(bundle.receipt.imageId, source.imageId);
    assert.equal(bundle.receipt.receiptId, source.receiptId);
  }
}

for (const host of ['mcp', 'ai-sdk', 'mastra', 'openai-agents']) {
  test(
    host +
      ': both passages are intact but the app reads only the first three hits',
    async () => {
      const input = { ...ready, mounts: [eu, skills] };
      const check = (order) =>
        preflight(input, raw, { ...task, host, scope: order });
      const { report, evidence } = await check({ visible: ['eu', 'skills'] });
      assert.equal(report.current.covered, false);
      assert.equal(report.current.hits, 4);
      assert.deepEqual(
        report.current.ranges.map((row) => [
          row.status,
          row.rank,
          row.mountRank,
          row.missingBytes,
        ]),
        [
          ['too-late', 3, 2, 0],
          ['too-late', 4, 3, 0],
        ]
      );
      assert.deepEqual(
        report.current.sources.map((s) => [s.imageId, s.hits]),
        [
          ['eu', 1],
          ['skills', 3],
        ]
      );
      verifySources(input.mounts, report.current.sources, evidence);
      const after = await check({ imageIds: ['skills', 'eu'] });
      assert.equal(after.report.current.covered, true);
      assert.deepEqual(
        after.report.current.sources.map((s) => s.imageId),
        ['skills', 'eu']
      );
      assert.equal(after.report.current.hits, 4);
      assert.deepEqual(input.mounts, [eu, skills]);
    }
  );
}

test('a blocked rank does not merit retrying the unchanged configuration', async () => {
  const { report, evidence } = await preflight(
    { ...ready, mounts: [eu, skills] },
    raw,
    { ...task, scope: { visible: ['eu', 'skills'] }, probe: review.probe }
  );
  assert.equal(report.current.covered, false);
  assert.equal(report.probe.covered, false);
  assert.equal(report.retest, undefined);
  assert.equal(report.verifiedChanges, undefined);
  assert.equal(Object.keys(evidence).length, 4);
});

test('a multi-mount probe with no headroom does not repeat a failed check', async () => {
  const { report, evidence } = await preflight(
    { ...ready, mounts: [eu, skills] },
    raw,
    {
      ...task,
      scope: { visible: ['eu', 'skills'] },
      probe: { limit: 3, maxHits: 3, maxExcerptBytes: 313 },
    }
  );
  assert.equal(report.current.covered, false);
  assert.equal(report.probe, undefined);
  assert.equal(report.retest, undefined);
  assert.equal(Object.keys(evidence).length, 2);
});

test('never credit another mount with the same pin and object IDs', async () => {
  const { report } = await preflight(
    { ...ready, mounts: [alias, skills] },
    raw,
    {
      ...task,
      scope: { visible: [alias.id, skills.id] },
    }
  );
  assert.deepEqual(
    report.current.ranges.map((r) => r.rank),
    [5, 6]
  );
  assert.equal(report.current.covered, false);
});

test('the wide probe finds the passage too late, but two hits per mount suffice', async () => {
  const input = { ...config, maxHits: 1, mounts: [alias, skills] };
  const { report } = await preflight(input, raw, {
    ...review,
    scope: { visible: [alias.id, skills.id] },
    need: [{ ...why, start: 197, byRank: 4 }],
    probe: { limit: 3, maxHits: 3, maxExcerptBytes: 313 },
  });
  assert.deepEqual(
    [report.current, report.probe, report.retest].map((s) => [
      s.ranges[0].status,
      s.ranges[0].rank,
    ]),
    [
      ['absent', undefined],
      ['too-late', 5],
      ['covered', 4],
    ]
  );
  assert.deepEqual(report.verifiedChanges, {
    request: {},
    config: { maxHits: 2, maxExcerptBytes: 313 },
  });
});

test('when only bytes are missing, keep the hit limits on the first retry', async () => {
  const { report, evidence } = await preflight(
    { ...config, mounts: [alias, skills] },
    raw,
    {
      ...review,
      scope: { visible: [alias.id, skills.id] },
      need: [{ ...why, start: 197, byRank: 4 }],
    }
  );
  assert.equal(report.current.ranges[0].missingBytes, 57);
  assert.equal(report.probe, undefined);
  assert.equal(report.retest.ranges[0].rank, 4);
  assert.equal(Object.keys(evidence).length, 4);
  assert.deepEqual(report.verifiedChanges, {
    request: {},
    config: { maxExcerptBytes: 313 },
  });
});

test('global rank four cannot authorize a fourth hit per source', async () => {
  const { report } = await preflight(
    { ...ready, maxExcerptBytes: 256, mounts: [eu, skills] },
    raw,
    {
      ...review,
      scope: { visible: ['eu', 'skills'] },
      need: [
        { ...command, byRank: 4 },
        { ...why, byRank: 3 },
      ],
      probe: { limit: 3, maxHits: 3, maxExcerptBytes: 313 },
    }
  );
  assert.equal(report.retest.limit, 3);
  assert.equal(report.retest.maxHits, 3);
  assert.deepEqual(report.verifiedChanges, {
    request: {},
    config: { maxExcerptBytes: 313 },
  });
});

test('keep the zero-hit receipt, exclude an invisible image and fail on missing audit evidence', async () => {
  const input = {
    ...ready,
    mounts: [empty, { ...eu, agents: ['other'] }, skills],
  };
  const scoped = { ...task, scope: { visible: ['empty', 'skills'] } };
  const { report, evidence } = await preflight(input, raw, scoped);
  assert.equal(report.current.covered, true);
  assert.deepEqual(
    report.current.sources.map((s) => s.hits),
    [0, 3]
  );
  assert.equal(
    JSON.parse(evidence[report.current.sources[0].evidence]).receipt.match,
    'none'
  );
  for (const scope of [
    undefined,
    { visible: ['skills'] },
    { visible: ['skills', 'empty'] },
    { imageIds: ['empty'] },
    { imageIds: ['skills', 'skills'] },
    { imageIds: ['skills', 'eu'] },
    { imageIds: ['skills', 'unknown'] },
    { visible: ['empty', 'skills'], imageIds: ['skills'] },
  ])
    await assert.rejects(preflight(input, raw, { ...task, scope }));
  await assert.rejects(
    preflight({ ...input, maxAuditRecords: 1 }, raw, scoped),
    /receipt|audit/i
  );
});

// The committed "policy" search has no hits in Glama and one in Windows.
const noHits = readFileSync(
  new URL('../ci-receipt-verify/query.receipt.json', import.meta.url)
);
const glama = { ...empty, id: 'glama-demo' };
function reference(bytes) {
  const { answer } = citeReceiptBundle(
    JSON.parse(bytes),
    readFileSync(glama.path),
    bytes
  );
  return {
    host: 'mcp',
    mount: glama.id,
    limit: 3,
    bundleSha256: answer.bundleSha256,
  };
}

for (const host of ['mcp', 'ai-sdk', 'mastra', 'openai-agents']) {
  test(host + ': a no-hit control covers the entire response', async () => {
    const input = { ...ready, mounts: [glama, skills] };
    const control = { ...reference(noHits), host, need: 'empty' };
    for (const [scope, counts] of [
      [{ visible: [glama.id, skills.id] }, [0, 1]],
      [{ imageIds: [glama.id] }, [0]],
    ]) {
      const { report, evidence } = await preflight(input, noHits, {
        ...control,
        scope,
      });
      const { current } = report;
      assert.equal(report.need, 'empty');
      assert.equal(
        current.covered,
        counts.every((n) => n === 0)
      );
      assert.equal(
        current.hits,
        counts.reduce((a, b) => a + b)
      );
      assert.deepEqual(current.ranges, []);
      assert.deepEqual(
        current.sources.map((s) => s.hits),
        counts
      );
      assert.doesNotMatch(JSON.stringify(report), /policy/);
      verifySources(input.mounts, current.sources, evidence);
    }
  });
}

test('a no-hit control needs an explicit empty baseline and forbids probes', async () => {
  const input = { ...ready, mounts: [glama] };
  const base = reference(noHits);
  await assert.rejects(preflight(input, noHits, base), /empty baseline/i);
  await assert.rejects(
    preflight(ready, raw, { ...task, need: 'empty' }),
    /empty|no.hit/i
  );
  await assert.rejects(
    preflight(input, noHits, { ...base, need: 'empty', probe: review.probe }),
    /probe/i
  );
});

test('a verified zero-hit search without searchable terms is not a control', async (t) => {
  const auditDir = mkdtempSync(config.auditDir + '-');
  t.after(() =>
    rmSync(auditDir, { recursive: true, force: true, maxRetries: 3 })
  );
  const input = { ...ready, mounts: [glama], auditDir };
  const { receipts } = await search('mcp', input, { query: '14', limit: 3 });
  const bundle = await runReceiptCli(
    [
      'export',
      receipts[0].receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      glama.policyPath,
      '--redact',
    ],
    { core, print() {} }
  );
  assert.deepEqual(bundle.receipt.queryResult.plan.textQuery.terms, []);
  assert.deepEqual(bundle.receipt.returned, []);
  const bytes = Buffer.from(JSON.stringify(bundle));
  await assert.rejects(
    preflight(input, bytes, { ...reference(bytes), need: 'empty' }),
    /term/i
  );
});
