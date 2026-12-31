import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cliRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const cliPath = path.join(cliRoot, 'bin/knolo.mjs');
const core = await import(
  pathToFileURL(path.join(cliRoot, '../core/dist/index.js')).href
);

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function withTempDir(t, prefix) {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('knolo freshness --help prints usage without requiring a pack or config', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-help-');
  const res = runCli(['freshness', '--help'], cwd);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /Usage: knolo freshness/);
  assert.match(res.stdout, /does not verify claim truth/);
});

test('pre-pack folder audit catches expired discount and missing refund owner, then passes when fixed', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-folder-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir, { recursive: true });

  writeFileSync(
    path.join(docsDir, 'discount.md'),
    [
      '---',
      'review_by: 2026-11-30',
      'owner: pricing-team',
      'source: promos/november.md',
      '---',
      '',
      '20% off annual plans.',
    ].join('\n')
  );
  writeFileSync(
    path.join(docsDir, 'refund-policy.md'),
    [
      '---',
      'review_by: 2027-03-01',
      'source: handbook/refunds.md',
      '---',
      '',
      'Refunds within 30 days.',
    ].join('\n')
  );

  const failRun = runCli(
    ['freshness', './docs', '--as-of', '2026-12-20', '--json'],
    cwd
  );
  assert.equal(failRun.status, 1);
  const failReceipt = JSON.parse(failRun.stdout);
  assert.equal(failReceipt.ok, false);
  assert.equal(failReceipt.scope, 'pre-pack');
  assert.equal(failReceipt.summary.expired, 1);
  assert.equal(failReceipt.summary.missingOwner, 1);
  assert.equal(failReceipt.summary.errors, 2);

  // Fix both issues and re-run with --out + verify.
  writeFileSync(
    path.join(docsDir, 'discount.md'),
    [
      '---',
      'review_by: 2027-02-15',
      'owner: pricing-team',
      'source: promos/q1.md',
      '---',
      '',
      '10% off annual plans.',
    ].join('\n')
  );
  writeFileSync(
    path.join(docsDir, 'refund-policy.md'),
    [
      '---',
      'review_by: 2027-03-01',
      'owner: support-ops',
      'source: handbook/refunds.md',
      '---',
      '',
      'Refunds within 30 days.',
    ].join('\n')
  );

  const passRun = runCli(
    [
      'freshness',
      './docs',
      '--as-of',
      '2026-12-20',
      '--out',
      'receipts/freshness.json',
      '--json',
    ],
    cwd
  );
  assert.equal(passRun.status, 0, passRun.stderr);
  const passReceipt = JSON.parse(passRun.stdout);
  assert.equal(passReceipt.ok, true);
  assert.equal(passReceipt.summary.fresh, 2);
  assert.equal(passReceipt.summary.errors, 0);

  const written = JSON.parse(
    readFileSync(path.join(cwd, 'receipts/freshness.json'), 'utf8')
  );
  assert.equal(written.receiptDigest, passReceipt.receiptDigest);

  const verifyRun = runCli(
    ['freshness', 'verify', 'receipts/freshness.json', '--json'],
    cwd
  );
  assert.equal(verifyRun.status, 0, verifyRun.stderr);
  const verified = JSON.parse(verifyRun.stdout);
  assert.equal(verified.ok, true);
  assert.equal(verified.receiptOk, true);
  assert.equal(verified.replayedImage, false);
});

test('repeated folder audits exclude only their valid output receipt and refuse to replace a source', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-output-folder-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir, { recursive: true });
  writeFileSync(
    path.join(docsDir, 'source.json'),
    JSON.stringify({
      owner: 'docs',
      source: 'catalog',
      review_by: '2027-03-01',
    }) + '\n'
  );

  const args = [
    'freshness',
    './docs',
    '--out',
    './docs/result.json',
    '--as-of',
    '2026-12-27',
    '--json',
  ];
  const first = runCli(args, cwd);
  assert.equal(first.status, 0, first.stderr);
  const firstReceipt = JSON.parse(first.stdout);
  assert.equal(firstReceipt.summary.checked, 1);
  const second = runCli(args, cwd);
  assert.equal(second.status, 0, second.stderr);
  const secondReceipt = JSON.parse(second.stdout);
  assert.equal(secondReceipt.summary.checked, 1);
  assert.equal(secondReceipt.receiptDigest, firstReceipt.receiptDigest);

  const outPath = path.join(docsDir, 'result.json');
  writeFileSync(outPath, '{"not":"a receipt"}\n');
  const before = readFileSync(outPath, 'utf8');
  const invalid = runCli(args, cwd);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /not a valid freshness receipt/);
  assert.equal(readFileSync(outPath, 'utf8'), before);
});

test('configured source scans exclude a valid in-folder receipt on repeat and do not overwrite a configured source', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-output-config-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir, { recursive: true });
  writeFileSync(
    path.join(cwd, 'knolo.config.json'),
    JSON.stringify({
      version: 1,
      sources: [{ name: 'docs', path: './docs' }],
    })
  );
  writeFileSync(
    path.join(docsDir, 'source.json'),
    JSON.stringify({
      owner: 'docs',
      source: 'catalog',
      review_by: '2027-03-01',
    }) + '\n'
  );
  const args = [
    'freshness',
    '--out',
    './docs/result.json',
    '--as-of',
    '2026-12-27',
    '--json',
  ];
  const first = runCli(args, cwd);
  assert.equal(first.status, 0, first.stderr);
  const firstReceipt = JSON.parse(first.stdout);
  const second = runCli(args, cwd);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(
    JSON.parse(second.stdout).receiptDigest,
    firstReceipt.receiptDigest
  );
  assert.equal(JSON.parse(second.stdout).summary.checked, 1);

  const sourcePath = path.join(docsDir, 'source.json');
  const before = readFileSync(sourcePath, 'utf8');
  const overwrite = runCli(
    [
      'freshness',
      '--out',
      './docs/source.json',
      '--as-of',
      '2026-12-27',
      '--json',
    ],
    cwd
  );
  assert.equal(overwrite.status, 1);
  assert.match(overwrite.stderr, /not a valid freshness receipt/);
  assert.equal(readFileSync(sourcePath, 'utf8'), before);
});

test('pre-pack JSON claim list and knolo.config.json default source discovery work end to end', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-claims-');
  const kbDir = path.join(cwd, 'kb');
  mkdirSync(kbDir, { recursive: true });
  writeFileSync(
    path.join(cwd, 'knolo.config.json'),
    JSON.stringify({
      version: 1,
      sources: [{ name: 'kb', path: './kb' }],
      output: { path: './dist/knowledge.knolo' },
    })
  );
  writeFileSync(
    path.join(kbDir, 'claims.json'),
    JSON.stringify({
      owner: 'sales-ops',
      source: 'catalog/2027.csv',
      claims: [
        { id: 'price-basic', review_by: '2027-04-01', text: '$19/mo' },
        { id: 'price-promo', review_by: '2026-12-26', text: '$15/mo' },
      ],
    })
  );

  const warnRun = runCli(['freshness', '--as-of', '2026-12-20', '--json'], cwd);
  assert.equal(warnRun.status, 0, warnRun.stderr);
  const receipt = JSON.parse(warnRun.stdout);
  assert.equal(receipt.summary.checked, 2);
  assert.equal(receipt.summary.fresh, 1);
  assert.equal(receipt.summary.expiring, 1);
  assert.equal(receipt.summary.warnings, 1);

  const strictRun = runCli(
    [
      'freshness',
      '--as-of',
      '2026-12-20',
      '--expiring-within',
      '7',
      '--fail-on-expiring',
      '--json',
    ],
    cwd
  );
  assert.equal(strictRun.status, 1);
  assert.equal(JSON.parse(strictRun.stdout).ok, false);
});

test('knolo freshness verifies V5 Knowledge Images and detects tampered receipts or swapped packs', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-v5-');
  const encoder = new TextEncoder();
  const image = core.createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'source: policies/refund.md\nowner: support-ops\nreview_by: 2027-06-01\n\nRefunds within 30 days.'
        ),
        meta: { scope: 'docs', path: 'policies/refund.md' },
      },
    ],
  });
  const imagePath = path.join(cwd, 'knowledge.v5');
  writeFileSync(imagePath, Buffer.from(image.bytes));

  const checkRun = runCli(
    [
      'freshness',
      'knowledge.v5',
      '--as-of',
      '2026-12-20',
      '--out',
      'freshness.receipt.json',
      '--json',
    ],
    cwd
  );
  assert.equal(checkRun.status, 0, checkRun.stderr);
  const receipt = JSON.parse(checkRun.stdout);
  assert.equal(receipt.scope, 'v5-image');
  assert.equal(receipt.pack.stateRoot, image.stateRoot);

  const verifyOk = runCli(
    [
      'freshness',
      'verify',
      'freshness.receipt.json',
      '--pack',
      'knowledge.v5',
      '--json',
    ],
    cwd
  );
  assert.equal(verifyOk.status, 0, verifyOk.stderr);
  assert.equal(JSON.parse(verifyOk.stdout).replayedImage, true);

  // Tamper with the receipt and verify it fails closed.
  const tampered = { ...receipt, ok: false };
  writeFileSync(
    path.join(cwd, 'tampered.json'),
    `${JSON.stringify(tampered, null, 2)}\n`
  );
  const verifyTampered = runCli(
    ['freshness', 'verify', 'tampered.json', '--pack', 'knowledge.v5'],
    cwd
  );
  assert.equal(verifyTampered.status, 1);
  assert.match(verifyTampered.stderr, /digest mismatch/);
});

test('knolo freshness rejects invalid flags and malformed dates', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-flags-');
  const badFlag = runCli(['freshness', '--bogus'], cwd);
  assert.equal(badFlag.status, 1);
  assert.match(badFlag.stderr, /Unknown flag/);

  const badDate = runCli(['freshness', '.', '--as-of', '2026-02-30'], cwd);
  assert.equal(badDate.status, 1);
  assert.match(badDate.stderr, /valid YYYY-MM-DD/);

  const badDays = runCli(['freshness', '.', '--expiring-within', '-3'], cwd);
  assert.equal(badDays.status, 1);
  assert.match(badDays.stderr, /non-negative integer/);
});

test('pre-pack JSON parent/child merge lets child reviewBy override parent review_by without false conflict and preserves inherited owner/source', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-merge-');
  const kbDir = path.join(cwd, 'kb');
  mkdirSync(kbDir, { recursive: true });
  writeFileSync(
    path.join(kbDir, 'claims.json'),
    JSON.stringify({
      review_by: '2026-11-01',
      owner: 'pricing-team',
      source: 'catalog/base.csv',
      claims: [
        {
          id: 'override-camel',
          reviewBy: '2027-05-01',
          owner: '   ',
          source: null,
        },
        {
          id: 'inherit-parent',
          owner: '',
        },
        {
          id: 'intra-conflict',
          review_by: '2027-05-01',
          reviewBy: '2027-06-01',
        },
      ],
    })
  );

  const run = runCli(
    ['freshness', './kb/claims.json', '--as-of', '2026-12-20', '--json'],
    cwd
  );
  assert.equal(run.status, 1);
  const receipt = JSON.parse(run.stdout);
  const byId = Object.fromEntries(
    receipt.entries.map((entry) => [entry.claimId, entry])
  );

  assert.equal(byId['override-camel'].status, 'fresh');
  assert.equal(byId['override-camel'].reviewBy, '2027-05-01');
  assert.equal(byId['override-camel'].owner, 'pricing-team');
  assert.equal(byId['override-camel'].source, 'catalog/base.csv');

  assert.equal(byId['inherit-parent'].status, 'expired');
  assert.equal(byId['inherit-parent'].reviewBy, '2026-11-01');
  assert.equal(byId['inherit-parent'].owner, 'pricing-team');
  assert.equal(byId['inherit-parent'].source, 'catalog/base.csv');

  assert.equal(byId['intra-conflict'].status, 'invalid-review-by');
});

test('freshness verify compares findings by subject, counts duplicates and gates only new errors', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-baseline-');
  const fresh = { source: 'manual', review_by: '2027-05-01' };
  const expiring = { source: 'manual', owner: 'docs', review_by: '2027-01-01' };
  const audit = (name, asOf, claims) => {
    writeFileSync(path.join(cwd, 'claims.json'), JSON.stringify(claims));
    const result = runCli(
      ['freshness', 'claims.json', '--as-of', asOf, '--out', name, '--json'],
      cwd
    );
    assert.equal(result.status, 1, result.stderr);
    return JSON.parse(result.stdout);
  };
  const overdue = { ...fresh, claim_id: 'old' };
  const duplicate = { ...fresh, claim_id: '重複' };
  const soon = { ...expiring, claim_id: 'soon' };
  const before = audit('before.json', '2026-12-20', [overdue, duplicate, soon]);
  const after = audit('after.json', '2026-12-21', [
    soon,
    duplicate,
    duplicate,
    { ...expiring, claim_id: 'next' },
  ]);
  assert.equal(before.summary.errors, after.summary.errors);
  const compare = [
    'freshness',
    'verify',
    'after.json',
    '--baseline',
    'before.json',
  ];
  const plain = runCli(compare, cwd);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /\+1 error missing-owner .*重複/);
  assert.match(plain.stdout, /-1 error missing-owner .*old/);
  const gate = runCli([...compare, '--json', '--fail-on-new-errors'], cwd);
  assert.equal(gate.status, 1, gate.stderr);
  const report = JSON.parse(gate.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.receiptOk, false);
  assert.equal(report.receiptDigest, after.receiptDigest);
  assert.equal(report.baseline.receiptDigest, before.receiptDigest);
  assert.equal(report.baseline.asOf, before.asOf);
  assert.equal(report.baseline.newErrors, 1);
  assert.equal(report.baseline.newWarnings, 1);
  assert.equal(report.baseline.unchanged, 2);
  const changes = report.baseline.changes;
  assert.equal(changes.length, 3);
  assert.deepEqual(
    changes.find((c) => c.claimId === '重複'),
    {
      code: 'missing-owner',
      severity: 'error',
      subjectId: 'claims.json#重複',
      path: 'claims.json',
      claimId: '重複',
      before: 1,
      after: 2,
    }
  );
  assert.equal(
    changes.some((c) => c.claimId === 'soon'),
    false
  );
  const next = audit('next.json', '2026-12-22', [
    duplicate,
    soon,
    { ...expiring, claim_id: 'another' },
  ]);
  assert.equal(next.ok, false);
  const warnings = runCli(
    [
      'freshness',
      'verify',
      'next.json',
      '--baseline',
      'after.json',
      '--json',
      '--fail-on-new-errors',
    ],
    cwd
  );
  assert.equal(warnings.status, 0, warnings.stderr);
  assert.equal(JSON.parse(warnings.stdout).baseline.newWarnings, 1);
});

test('freshness verify requires a verified baseline with the same scope and policy', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-compare-');
  const asOf = '2026-12-21';
  const current = core.checkKnowledgeFreshnessEntriesV1([], { asOf });
  const different = core.checkKnowledgeFreshnessEntriesV1([], {
    asOf,
    requireReviewBy: true,
  });
  const image = core.createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('Hello'), meta: {} },
    ],
  });
  const packed = core.checkKnowledgeImageFreshnessV5(image.bytes, { asOf });
  writeFileSync(path.join(cwd, 'test.v5'), image.bytes);
  for (const [file, value] of Object.entries({
    current,
    different,
    packed,
    broken: { ...current, ok: !current.ok },
  })) {
    writeFileSync(path.join(cwd, file), JSON.stringify(value));
  }
  const check = (...args) => runCli(['freshness', 'verify', ...args], cwd);
  for (const [args, message] of [
    [['current', '--baseline', 'broken'], /digest mismatch/],
    [['broken', '--baseline', 'current'], /digest mismatch/],
    [['current', '--baseline', 'packed'], /same scope/],
    [['current', '--baseline', 'different'], /same policy/],
    [['current', '--baseline'], /Missing value/],
    [
      ['current', '--baseline', 'current', '--baseline', 'current'],
      /Duplicate/,
    ],
    [['current', '--fail-on-new-errors'], /requires --baseline/],
  ]) {
    const result = check(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, message);
  }
  const replay = check(
    'packed',
    '--pack',
    'test.v5',
    '--baseline',
    'packed',
    '--json'
  );
  assert.equal(replay.status, 0, replay.stderr);
  const report = JSON.parse(replay.stdout);
  assert.equal(report.replayedImage, true);
  assert.deepEqual(report.baseline.changes, []);
  assert.equal(report.baseline.unchanged, packed.findings.length);
  assert.equal(
    'baseline' in JSON.parse(check('current', '--json').stdout),
    false
  );
});

test('freshness verify drains a large piped comparison when warnings expire', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-expiry-');
  const entries = Array.from({ length: 260 }, (_, i) => ({
    id: 'review-' + i,
    path: 'manual.md',
    source: 'owner guide',
    owner: 'helpdesk',
    reviewBy: '2027-01-01',
  }));
  for (const asOf of ['2026-12-31', '2027-01-02']) {
    const receipt = core.checkKnowledgeFreshnessEntriesV1(entries, { asOf });
    writeFileSync(path.join(cwd, asOf), JSON.stringify(receipt));
  }
  const gate = runCli(
    [
      'freshness',
      'verify',
      '2027-01-02',
      '--baseline',
      '2026-12-31',
      '--fail-on-new-errors',
      '--json',
    ],
    cwd
  );
  assert.equal(gate.status, 1, gate.stderr);
  const { baseline } = JSON.parse(gate.stdout);
  assert.equal(baseline.newErrors, entries.length);
  assert.equal(baseline.newWarnings, 0);
  assert.equal(baseline.changes.length, entries.length * 2);
  for (const row of baseline.changes) {
    assert.equal(row.code, row.after ? 'expired' : 'expiring-soon');
  }
});
