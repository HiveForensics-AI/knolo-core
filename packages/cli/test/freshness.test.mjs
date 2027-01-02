import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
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

test('freshness refuses to overwrite a source through a hard-link output alias', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-output-hardlink-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir, { recursive: true });
  const sourcePath = path.join(docsDir, 'source.json');
  const aliasPath = path.join(docsDir, 'result.json');
  const source =
    JSON.stringify({
      owner: 'docs',
      source: 'catalog',
      review_by: '2027-03-01',
    }) + '\n';
  writeFileSync(sourcePath, source);
  linkSync(sourcePath, aliasPath);

  const result = runCli(
    [
      'freshness',
      './docs',
      '--out',
      './docs/result.json',
      '--as-of',
      '2026-12-27',
      '--json',
    ],
    cwd
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /overwrite source file through an alias/);
  assert.equal(readFileSync(sourcePath, 'utf8'), source);
  assert.equal(readFileSync(aliasPath, 'utf8'), source);
});

test(
  'freshness compares source and output paths case-insensitively on Windows',
  { skip: process.platform !== 'win32' },
  (t) => {
    const cwd = withTempDir(t, 'knolo-freshness-output-case-');
    const docsDir = path.join(cwd, 'docs');
    mkdirSync(docsDir, { recursive: true });
    const sourcePath = path.join(docsDir, 'source.json');
    const source = JSON.stringify({ owner: 'docs', source: 'catalog' }) + '\n';
    writeFileSync(sourcePath, source);

    const result = runCli(
      [
        'freshness',
        './docs/source.json',
        '--out',
        './docs/SOURCE.JSON',
        '--as-of',
        '2026-12-27',
        '--json',
      ],
      cwd
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /overwrite the input file/);
    assert.equal(readFileSync(sourcePath, 'utf8'), source);
  }
);

test(
  'freshness refuses a FIFO output instead of blocking on it',
  { skip: process.platform === 'win32' },
  (t) => {
    const cwd = withTempDir(t, 'knolo-freshness-output-fifo-');
    const docsDir = path.join(cwd, 'docs');
    mkdirSync(docsDir, { recursive: true });
    writeFileSync(
      path.join(docsDir, 'source.md'),
      'owner: docs\nsource: catalog\nreview_by: 2027-03-01\n'
    );
    const outputPath = path.join(cwd, 'receipt.json');
    const fifo = spawnSync('mkfifo', [outputPath], { encoding: 'utf8' });
    assert.equal(fifo.status, 0, fifo.stderr);

    const result = runCli(
      ['freshness', './docs', '--out', './receipt.json', '--json'],
      cwd
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /not a regular file/);
  }
);

test(
  'freshness refuses an output symlink that would overwrite a source file',
  { skip: process.platform === 'win32' },
  (t) => {
    const cwd = withTempDir(t, 'knolo-freshness-output-symlink-');
    const docsDir = path.join(cwd, 'docs');
    mkdirSync(docsDir, { recursive: true });
    const sourcePath = path.join(docsDir, 'source.json');
    const aliasPath = path.join(docsDir, 'result.json');
    const source =
      JSON.stringify({
        owner: 'docs',
        source: 'catalog',
        review_by: '2027-03-01',
      }) + '\n';
    writeFileSync(sourcePath, source);
    symlinkSync(sourcePath, aliasPath);

    const result = runCli(
      [
        'freshness',
        './docs',
        '--out',
        './docs/result.json',
        '--as-of',
        '2026-12-27',
        '--json',
      ],
      cwd
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /symbolic link in --out path/);
    assert.equal(readFileSync(sourcePath, 'utf8'), source);
  }
);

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

test('JSON claim rows keep their IDs and findings after packing with a parent claim_id', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-ids-');
  const bytes = Buffer.from(
    JSON.stringify({
      claim_id: 'opening-hours',
      owner: 'ops',
      source: 'hours.json',
      review_by: '2027-02-01',
      claims: [
        { id: 'sun', review_by: '2026-12-01' },
        { text: 'Closed on bank holidays' },
        { claimId: 'mon', id: 'monday' },
        { claim_id: 'tue', claimId: 'tuesday', id: 't' },
      ],
    })
  );
  const image = core.createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [{ kind: 'claims', bytes, meta: { path: 'hours.json' } }],
  });
  writeFileSync(path.join(cwd, 'hours.json'), bytes);
  writeFileSync(path.join(cwd, 'hours.v5'), image.bytes);

  for (const file of ['hours.json', 'hours.v5']) {
    const res = runCli(
      ['freshness', file, '--as-of', '2026-12-20', '--json'],
      cwd
    );
    assert.equal(res.status, 1, res.stderr);
    const { entries, findings } = JSON.parse(res.stdout);
    assert.deepEqual(
      entries.map((e) => e.claimId),
      ['claim-2', 'mon', 'sun', 'tue'],
      file
    );
    assert.deepEqual(
      findings.map((f) => [f.code, f.claimId]),
      [['expired', 'sun']],
      file
    );
  }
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

test('freshness writes --out to the exact path without trimming a leading space', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-path-');
  const input = {
    review_by: '2027-03-01',
    owner: 'support',
    source: 'handbook',
  };
  writeFileSync(path.join(cwd, 'claim.json'), JSON.stringify(input));
  // These are two distinct legal names on POSIX and Windows.
  const neighbor = path.join(cwd, 'audit.json');
  writeFileSync(neighbor, 'unrelated preexisting file');
  const audit = runCli(
    [
      'freshness',
      'claim.json',
      '--out',
      ' audit.json',
      '--as-of',
      ' 2026-12-20 ',
      '--expiring-within',
      ' 14 ',
      '--json',
    ],
    cwd
  );
  assert.equal(audit.status, 0, audit.stderr);
  assert.equal(readFileSync(neighbor, 'utf8'), 'unrelated preexisting file');
  const written = JSON.parse(
    readFileSync(path.join(cwd, ' audit.json'), 'utf8')
  );
  assert.equal(written.receiptDigest, JSON.parse(audit.stdout).receiptDigest);
});

test('freshness verify uses the exact --pack path including a leading space', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-verify-path-');
  const image = core.createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'source: handbook.md\nowner: support\nreview_by: 2027-03-01\n\nPolicy text.'
        ),
        meta: { scope: 'docs', path: 'handbook.md' },
      },
    ],
  });
  const pack = ' knowledge.v5';
  writeFileSync(path.join(cwd, pack), Buffer.from(image.bytes));
  writeFileSync(path.join(cwd, 'knowledge.v5'), 'unrelated file');
  const audit = runCli(
    [
      'freshness',
      pack,
      '--as-of',
      '2026-12-20',
      '--out',
      'receipt.json',
      '--json',
    ],
    cwd
  );
  assert.equal(audit.status, 0, audit.stderr);
  const verify = runCli(
    ['freshness', 'verify', 'receipt.json', '--pack', pack, '--json'],
    cwd
  );
  assert.equal(verify.status, 0, verify.stderr);
  assert.equal(JSON.parse(verify.stdout).replayedImage, true);
});
