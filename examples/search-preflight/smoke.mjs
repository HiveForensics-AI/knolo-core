import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { citeReceiptBundle } from '@knolo/tools';
import { checkResponse, preflight } from './preflight.mjs';
import { config, raw, review } from './windows.mjs';

const [mount] = config.mounts;
const image = readFileSync(mount.path);
const spans = JSON.parse(raw).receipt.returned;

for (const host of ['mcp', 'ai-sdk', 'mastra', 'openai-agents']) {
  test(
    host +
      ' separates the host cap from the requested limit and the excerpt cap',
    async () => {
      const before = structuredClone(config);
      const { report, evidence } = await preflight(config, raw, {
        ...review,
        host,
      });
      assert.deepEqual(config, before);
      assert.equal(report.current.covered, false);
      assert.equal(report.current.appliedLimit, 2);
      assert.deepEqual(
        report.current.ranges.map((r) => r.status),
        ['covered', 'short', 'absent']
      );
      const { retest } = report;
      assert.equal(retest.covered, true);
      assert.deepEqual(report.verifiedChanges, {
        request: {},
        config: { maxHits: 3, maxExcerptBytes: 313 },
      });
      assert.deepEqual(
        [retest.limit, retest.maxHits, retest.maxExcerptBytes],
        [3, 3, 313]
      );
      for (const [key, bytes] of Object.entries(evidence)) {
        const { report: verified, answer } = citeReceiptBundle(
          JSON.parse(bytes),
          image,
          bytes
        );
        assert.equal(verified.decision, 'allow');
        assert.equal(verified.receiptId, report[key].receiptId);
        assert.equal(answer.bundleSha256, report[key].bundleSha256);
      }
      assert.equal(JSON.stringify(report).includes('CRLF fixtures'), false);
    }
  );
}

test('an unchanged result can still omit the last parenthesis of the Check expression', async () => {
  // The skill header, the cause of CRLF and the JS expression. The host only
  // needs the first 196 bytes of the second hit, not its full 313 bytes.
  const need = [
    [65, 201],
    [66, 196],
    [164, 243],
  ].map(([start, end], i) => ({
    objectId: spans[i].objectId,
    start,
    end,
    byRank: i + 1,
  }));
  const { report, evidence } = await preflight(
    { ...config, maxHits: 4, maxExcerptBytes: 242 },
    raw,
    { ...review, need }
  );
  const { current, retest } = report;
  assert.deepEqual(
    current.ranges.map((r) => r.missingBytes),
    [0, 0, 1]
  );
  assert.deepEqual(report.verifiedChanges, {
    request: {},
    config: { maxExcerptBytes: 243 },
  });
  assert.deepEqual([retest.limit, retest.maxHits], [3, 4]);
  assert.equal(retest.covered, true);
  assert.deepEqual(
    JSON.parse(evidence.current).receipt.queryResult,
    JSON.parse(evidence.retest).receipt.queryResult
  );
});

test('the request can bind even when the host allows more hits', async () => {
  const { report } = await preflight(
    { ...config, maxHits: 4, maxExcerptBytes: 400 },
    raw,
    { ...review, limit: 1 }
  );
  assert.equal(report.current.appliedLimit, 1);
  assert.deepEqual(report.verifiedChanges, {
    request: { limit: 3 },
    config: {},
  });
  assert.deepEqual(
    [report.retest.limit, report.retest.maxHits, report.retest.maxExcerptBytes],
    [3, 4, 400]
  );
  assert.equal(report.retest.covered, true);
});

test('do not relax a rank requirement or widen a budget without permission', async () => {
  const need = [{ ...spans[2], byRank: 2 }];
  const { report } = await preflight(config, raw, { ...review, need });
  assert.equal(report.probe.ranges[0].status, 'too-late');
  assert.equal(report.retest, undefined);
  assert.equal(report.verifiedChanges, undefined);
  const check = await preflight(config, raw, { ...review, probe: undefined });
  assert.deepEqual(Object.keys(check.evidence), ['current']);
});

test('the demo does not authorize lowering the default host limits', async () => {
  const { agentId, auditDir, mounts } = config;
  const defaults = { agentId, auditDir, mounts };
  await assert.rejects(preflight(defaults, raw, review), /Probe ceilings/);
  const { report } = await preflight(defaults, raw, {
    ...review,
    probe: undefined,
  });
  assert.equal(report.current.covered, true);
});

test('a good current configuration needs no probe', async () => {
  const { report, evidence } = await preflight(
    { ...config, maxHits: 3, maxExcerptBytes: 313 },
    raw,
    review
  );
  assert.equal(report.current.covered, true);
  assert.deepEqual(Object.keys(evidence), ['current']);
});

test('reject a wrong digest, an unreviewed byte, an invisible image and rebuild hooks', async () => {
  await assert.rejects(
    preflight(config, Buffer.concat([raw, Buffer.from(' ')]), review),
    /pin mismatch/
  );
  await assert.rejects(
    preflight(config, raw, { ...review, need: [{ ...spans[0], end: 202 }] }),
    /required range/
  );
  await assert.rejects(
    preflight(
      { ...config, mounts: [mount, { ...mount, id: 'other' }] },
      raw,
      review
    ),
    /exactly one/
  );
  await assert.rejects(
    preflight({ ...config, agentId: 'different' }, raw, review),
    /unavailable/
  );
  await assert.rejects(
    preflight(
      { ...config, autoRebuild: { command: 'unused', args: ['unused'] } },
      raw,
      review
    ),
    /static/
  );
});

test('exclude empty and hand-written EQL examples even when they verify', async () => {
  for (const [dir, file, imageFile] of [
    ['ci-receipt-verify', 'query.receipt.json', '../glama/demo.v5'],
    [
      'solana-token-2022-security-pack/verification',
      'search.receipt.json',
      'skills.v5',
    ],
  ]) {
    const base = fileURLToPath(new URL('../' + dir + '/', import.meta.url));
    const bytes = readFileSync(join(base, file));
    const bundle = JSON.parse(bytes);
    const path = join(base, imageFile);
    const { answer } = citeReceiptBundle(bundle, readFileSync(path), bytes);
    const source = {
      ...mount,
      path,
      principal: bundle.principal,
      sha256: answer.pack.byteSha256,
      stateRoot: answer.pack.stateRoot,
    };
    await assert.rejects(
      preflight({ ...config, mounts: [source] }, bytes, {
        ...review,
        bundleSha256: answer.bundleSha256,
      }),
      /empty baseline|text search hit/
    );
  }
});

test('an intact audit record cannot excuse an altered response', async () => {
  const { receipt } = JSON.parse(raw);
  const { imageId, receiptId, stateRoot, match } = receipt;
  const { planRoot, resultRoot } = receipt.queryResult;
  const item = { imageId, receiptId, stateRoot, match, planRoot, resultRoot };
  const hits = spans.map((span) => ({
    ...item,
    ...span,
    kind: 'chunk',
    excerpt: 'altered',
  }));
  const response = { receipts: [item], hits };
  const objects = new Map(
    spans.map((span) => [span.objectId, Buffer.alloc(span.end)])
  );
  assert.throws(
    () => checkResponse(response, receipt, objects),
    /Received text/
  );
  hits[0].receiptId = 'other';
  assert.throws(() => checkResponse(response, receipt, objects), /identifiers/);
});

test('CLI fails the original check even when the saved retest passes', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'search preflight '));
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }));
  const auditDir = join(cwd, 'live');
  const entry = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const run = (settings, evidence) => {
    writeFileSync(
      join(cwd, 'config.json'),
      '\uFEFF' + JSON.stringify({ ...settings, auditDir })
    );
    return spawnSync(
      process.execPath,
      [entry, 'config.json', 'bundle.json', 'review.json', evidence],
      { cwd, encoding: 'utf8', windowsHide: true }
    );
  };
  const guide = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
  const sample = guide.split('```json')[1].split('```')[0];
  writeFileSync(join(cwd, 'review.json'), sample);
  writeFileSync(join(cwd, 'bundle.json'), raw);
  const first = run(config, 'attempt');
  assert.equal(first.status, 1, first.stderr);
  const report = JSON.parse(first.stdout);
  assert.deepEqual(
    report.current.ranges.map((r) => r.status),
    ['short', 'absent']
  );
  assert.deepEqual(report.verifiedChanges.config, {
    maxHits: 3,
    maxExcerptBytes: 313,
  });
  const bytes = readFileSync(join(cwd, 'attempt', 'retest.json'));
  const { answer } = citeReceiptBundle(JSON.parse(bytes), image, bytes);
  assert.equal(answer.bundleSha256, report.retest.bundleSha256);
  const fixed = { ...config, ...report.verifiedChanges.config };
  const second = run(fixed, 'fixed');
  assert.equal(second.status, 0, second.stderr);
  assert.equal(JSON.parse(second.stdout).current.covered, true);
  assert.equal(run(fixed, 'attempt').status, 2);
  assert.equal(existsSync(auditDir), false);
});
