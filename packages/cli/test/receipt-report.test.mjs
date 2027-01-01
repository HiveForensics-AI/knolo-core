import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runReceiptCli } from '../bin/receipt.mjs';

const coreUrl = pathToFileURL(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../core/dist/index.js'
  )
).href;
const core = await import(coreUrl);
const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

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

function imageWith(text = 'billing note') {
  return core.createKnowledgeImageV5({
    actor: 'receipt-report-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

function queryReceipt(image, receiptId, createdAt) {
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
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId,
    createdAt,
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
    returned: hit ? [{ objectId: hit.objectId, start: 0, end: 7 }] : [],
  };
  return {
    ...body,
    recordDigest: core.digestDomain(
      'openclaw-query-receipt',
      core.canonicalCbor(body)
    ),
  };
}

async function layout() {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-report-'));
  const home = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-report-home-'));
  return { cwd, home };
}

async function exportAll(
  cwd,
  home,
  { redact = false, extraReceipt = false } = {}
) {
  const image = imageWith();
  const first = queryReceipt(
    image,
    'qr_0123456789abcdef01234567',
    '2026-12-01T00:00:00.000Z'
  );
  await mkdir(path.join(cwd, 'audit'));
  await writeFile(
    path.join(cwd, 'audit', `${first.receiptId}.json`),
    `${JSON.stringify(first)}\n`
  );
  if (extraReceipt) {
    const second = queryReceipt(
      image,
      'qr_1123456789abcdef01234567',
      '2026-12-02T00:00:00.000Z'
    );
    await writeFile(
      path.join(cwd, 'audit', `${second.receiptId}.json`),
      `${JSON.stringify(second)}\n`
    );
  }
  await writeFile(path.join(cwd, 'policy.json'), `${JSON.stringify(policy)}\n`);
  await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
  const args = [
    'export',
    '--all',
    '--audit-dir',
    'audit',
    '--policy',
    'policy.json',
    '--out',
    extraReceipt ? 'export-two' : 'export-one',
  ];
  if (redact) args.push('--redact');
  await runReceiptCli(args, { core, cwd, homeDir: home, print: () => {} });
  return { image, out: extraReceipt ? 'export-two' : 'export-one' };
}

test('receipt report writes self-contained HTML and verify accepts it', async () => {
  const { cwd, home } = await layout();
  try {
    await exportAll(cwd, home, { redact: true });
    const snapshot = await runReceiptCli(
      [
        'report',
        '--from',
        'export-one',
        '--pack',
        'skills.v5',
        '--out',
        'report.html',
        '--title',
        'Audit <review>',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(snapshot.summary.verified, 1);
    assert.equal(snapshot.summary.failed, 0);
    assert.equal(snapshot.summary.redacted, 1);
    const html = await readFile(path.join(cwd, 'report.html'), 'utf8');
    assert.match(html, /<!DOCTYPE html>/);
    assert.equal(html.includes('http://'), false);
    assert.equal(html.includes('https://'), false);
    assert.equal(html.includes(cwd), false);
    assert.equal(html.includes('run-1'), false);
    assert.match(html, /Audit &lt;review&gt;/);
    assert.match(html, /FROM chunk SEARCH/);
    assert.match(html, /skills\/SKILL.md/);
    assert.match(html, /does not mean the content is true/);
    assert.match(html, /Verification level: legacy-redacted/);
    const verified = await runReceiptCli(
      [
        'report',
        'verify',
        '--report',
        'report.html',
        '--from',
        'export-one',
        '--pack',
        'skills.v5',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(verified.ok, true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('receipt report shows a tampered bundle as failed and verify exits non-zero', async () => {
  const { cwd, home } = await layout();
  try {
    await exportAll(cwd, home);
    const bundlePath = path.join(
      cwd,
      'export-one',
      'qr_0123456789abcdef01234567.receipt.json'
    );
    const original = await readFile(bundlePath, 'utf8');
    await writeFile(bundlePath, original.replace('billing', 'billinx'));
    const snapshot = await runReceiptCli(
      [
        'report',
        '--from',
        'export-one',
        '--pack',
        'skills.v5',
        '--out',
        'report.html',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(snapshot.summary.failed, 1);
    const html = await readFile(path.join(cwd, 'report.html'), 'utf8');
    assert.match(html, /Verification: fail/);
    const result = spawnSync(
      process.execPath,
      [
        cliPath,
        'receipt',
        'report',
        'verify',
        '--report',
        'report.html',
        '--from',
        'export-one',
        '--pack',
        'skills.v5',
      ],
      { cwd, encoding: 'utf8' }
    );
    assert.notEqual(result.status, 0);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('receipt report --previous lists receipts added since the earlier export', async () => {
  const { cwd, home } = await layout();
  try {
    await exportAll(cwd, home);
    const image = imageWith();
    const second = queryReceipt(
      image,
      'qr_1123456789abcdef01234567',
      '2026-12-02T00:00:00.000Z'
    );
    await writeFile(
      path.join(cwd, 'audit', `${second.receiptId}.json`),
      `${JSON.stringify(second)}\n`
    );
    await runReceiptCli(
      [
        'export',
        '--all',
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--out',
        'export-two',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    const snapshot = await runReceiptCli(
      [
        'report',
        '--from',
        'export-two',
        '--previous',
        'export-one',
        '--pack',
        'skills.v5',
        '--out',
        'report.html',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.deepEqual(snapshot.previous.added, ['qr_1123456789abcdef01234567']);
    const html = await readFile(path.join(cwd, 'report.html'), 'utf8');
    assert.match(html, /Changes since the previous export/);
    assert.match(html, /qr_1123456789abcdef01234567/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('receipt report includes journal and answer-binding results when asked', async () => {
  const { cwd, home } = await layout();
  try {
    await exportAll(cwd, home);
    await runReceiptCli(['journal', 'migrate', '--audit-dir', 'audit'], {
      core,
      cwd,
      homeDir: home,
      print: () => {},
    });
    await mkdir(path.join(cwd, 'answers'));
    await writeFile(
      path.join(cwd, 'answers', 'answer.json'),
      `${JSON.stringify({
        version: 'knolo-verified-answer-v2',
        answerSha256:
          'sha256-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        receipts: [
          {
            receiptId: 'qr_0123456789abcdef01234567',
            receiptSha256: 'abc',
          },
        ],
      })}\n`
    );
    const snapshot = await runReceiptCli(
      [
        'report',
        '--from',
        'export-one',
        '--pack',
        'skills.v5',
        '--out',
        'report.html',
        '--audit-dir',
        'audit',
        '--answers',
        'answers',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(snapshot.journal.ok, true);
    assert.equal(snapshot.answers[0].receiptsPresent, true);
    const html = await readFile(path.join(cwd, 'report.html'), 'utf8');
    assert.match(html, /Journal/);
    assert.match(html, /Answer binding/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
