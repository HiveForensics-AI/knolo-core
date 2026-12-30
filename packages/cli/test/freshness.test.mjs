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

const UTF8_BOM = '\uFEFF';

function writeBomJson(filePath, value) {
  writeFileSync(filePath, `${UTF8_BOM}${JSON.stringify(value, null, 2)}\n`);
}

const BOM_CLAIMS = [
  {
    id: 'warranty',
    text: 'Warranty lasts two years.',
    review_by: '2027-02-02',
    owner: 'support',
    source: 'handbook/warranty.md',
  },
  {
    id: 'returns',
    text: 'Returns are accepted within 30 days.',
    review_by: '2025-03-01',
    owner: 'support',
    source: 'handbook/returns.md',
  },
];

test('freshness reads a JSON claims file saved with a leading UTF-8 BOM', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-bom-file-');
  // Same file name in two directories, so the receipt digest can be compared.
  const plainDir = path.join(cwd, 'plain');
  const bomDir = path.join(cwd, 'bom');
  mkdirSync(plainDir);
  mkdirSync(bomDir);
  writeFileSync(
    path.join(plainDir, 'claims.json'),
    `${JSON.stringify(BOM_CLAIMS, null, 2)}\n`
  );
  writeBomJson(path.join(bomDir, 'claims.json'), BOM_CLAIMS);

  const plain = runCli(
    ['freshness', 'claims.json', '--as-of', '2026-12-27', '--json'],
    plainDir
  );
  const bom = runCli(
    ['freshness', 'claims.json', '--as-of', '2026-12-27', '--json'],
    bomDir
  );
  assert.equal(plain.status, 1, plain.stderr);
  assert.equal(bom.status, 1, bom.stderr);
  assert.doesNotMatch(bom.stderr, /Invalid JSON/);

  const plainReceipt = JSON.parse(plain.stdout);
  const bomReceipt = JSON.parse(bom.stdout);
  const summarize = (receipt) =>
    receipt.entries.map((entry) => [
      entry.claimId,
      entry.status,
      entry.reviewBy,
      entry.owner,
      entry.source,
    ]);
  assert.deepEqual(summarize(bomReceipt), summarize(plainReceipt));
  assert.deepEqual(bomReceipt.summary, plainReceipt.summary);
  assert.equal(bomReceipt.receiptDigest, plainReceipt.receiptDigest);
  assert.equal(bomReceipt.entries.length, 2);
  assert.equal(
    bomReceipt.entries.find((entry) => entry.claimId === 'returns').status,
    'expired'
  );
});

test('freshness reads a BOM-prefixed JSON object and { claims } wrapper', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-bom-object-');
  writeBomJson(path.join(cwd, 'single.json'), {
    id: 'single',
    review_by: '2027-06-01',
    owner: 'docs',
    source: 'docs/single.md',
  });
  writeBomJson(path.join(cwd, 'wrapped.json'), {
    owner: 'team',
    source: 'wiki',
    claims: [{ claim_id: 'x1', review_by: '2027-06-01' }],
  });

  const single = runCli(
    ['freshness', 'single.json', '--as-of', '2026-12-27', '--json'],
    cwd
  );
  assert.equal(single.status, 0, single.stderr);
  const singleReceipt = JSON.parse(single.stdout);
  assert.equal(singleReceipt.entries[0].status, 'fresh');
  assert.equal(singleReceipt.entries[0].owner, 'docs');

  const wrapped = runCli(
    ['freshness', 'wrapped.json', '--as-of', '2026-12-27', '--json'],
    cwd
  );
  assert.equal(wrapped.status, 0, wrapped.stderr);
  const wrappedReceipt = JSON.parse(wrapped.stdout);
  assert.equal(wrappedReceipt.entries.length, 1);
  assert.equal(wrappedReceipt.entries[0].claimId, 'x1');
  assert.equal(wrappedReceipt.entries[0].owner, 'team');
  assert.equal(wrappedReceipt.entries[0].source, 'wiki');
});

test('one BOM-prefixed JSON file does not abort a folder audit', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-bom-folder-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir, { recursive: true });
  writeBomJson(path.join(docsDir, 'claims.json'), BOM_CLAIMS);
  writeFileSync(
    path.join(docsDir, 'policy.md'),
    [
      '---',
      'review_by: 2027-06-01',
      'owner: docs',
      'source: handbook/policy.md',
      '---',
      '',
      'Refunds within 14 days.',
      '',
    ].join('\n')
  );

  const run = runCli(
    ['freshness', './docs', '--as-of', '2026-12-27', '--json'],
    cwd
  );
  assert.equal(run.status, 1, run.stderr);
  assert.doesNotMatch(run.stderr, /Invalid JSON/);
  const receipt = JSON.parse(run.stdout);
  assert.equal(receipt.summary.checked, 3);
  assert.equal(receipt.summary.expired, 1);
  assert.equal(
    receipt.entries.find((entry) => entry.path === 'policy.md').status,
    'fresh'
  );
});

test('freshness reads knolo.config.json saved with a leading UTF-8 BOM', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-bom-config-');
  mkdirSync(path.join(cwd, 'docs'), { recursive: true });
  writeBomJson(path.join(cwd, 'docs', 'claims.json'), [BOM_CLAIMS[0]]);
  writeFileSync(
    path.join(cwd, 'knolo.config.json'),
    `${UTF8_BOM}${JSON.stringify(
      {
        version: 1,
        sources: [{ name: 'docs', path: './docs' }],
        output: { path: './dist/knowledge.knolo' },
      },
      null,
      2
    )}\n`
  );

  const run = runCli(['freshness', '--as-of', '2026-12-27', '--json'], cwd);
  assert.equal(run.status, 0, run.stderr);
  const receipt = JSON.parse(run.stdout);
  assert.equal(receipt.summary.checked, 1);
  assert.equal(receipt.entries[0].claimId, 'warranty');
  assert.equal(receipt.entries[0].status, 'fresh');
});

test('freshness verify accepts a receipt saved with a leading UTF-8 BOM', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-bom-receipt-');
  writeFileSync(
    path.join(cwd, 'claims.json'),
    `${JSON.stringify(BOM_CLAIMS, null, 2)}\n`
  );
  const audit = runCli(
    [
      'freshness',
      'claims.json',
      '--as-of',
      '2026-12-27',
      '--json',
      '--out',
      'receipt.json',
    ],
    cwd
  );
  assert.equal(audit.status, 1, audit.stderr);
  const receiptText = readFileSync(path.join(cwd, 'receipt.json'), 'utf8');
  writeFileSync(
    path.join(cwd, 'receipt-bom.json'),
    `${UTF8_BOM}${receiptText}`
  );

  const plain = runCli(['freshness', 'verify', 'receipt.json'], cwd);
  const bom = runCli(['freshness', 'verify', 'receipt-bom.json'], cwd);
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(bom.status, 0, bom.stderr);
  assert.equal(bom.stdout, plain.stdout);
  assert.match(bom.stdout, /receiptOk=false/);

  const tampered = JSON.parse(receiptText);
  tampered.summary.checked += 1;
  writeFileSync(
    path.join(cwd, 'tampered-bom.json'),
    `${UTF8_BOM}${JSON.stringify(tampered, null, 2)}\n`
  );
  const bad = runCli(['freshness', 'verify', 'tampered-bom.json'], cwd);
  assert.notEqual(bad.status, 0);
});

test('freshness still rejects malformed JSON and a BOM that is not leading', (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-bom-invalid-');
  writeFileSync(path.join(cwd, 'broken.json'), `${UTF8_BOM}[{"id": "a",`);
  const broken = runCli(
    ['freshness', 'broken.json', '--as-of', '2026-12-27'],
    cwd
  );
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /Invalid JSON in broken\.json/);

  writeFileSync(
    path.join(cwd, 'inner-bom.json'),
    `[${UTF8_BOM}{"id": "a", "review_by": "2027-01-01"}]`
  );
  const inner = runCli(
    ['freshness', 'inner-bom.json', '--as-of', '2026-12-27'],
    cwd
  );
  assert.equal(inner.status, 1);
  assert.match(inner.stderr, /Invalid JSON in inner-bom\.json/);

  writeFileSync(path.join(cwd, 'receipt.json'), `${UTF8_BOM}{`);
  const receipt = runCli(['freshness', 'verify', 'receipt.json'], cwd);
  assert.equal(receipt.status, 1);
  assert.match(receipt.stderr, /Receipt JSON is invalid/);
});

test('freshness --out replaces a saved BOM receipt and preserves other source files', async (t) => {
  const { runFreshnessCli } = await import(
    pathToFileURL(path.join(cliRoot, 'bin/freshness.mjs')).href
  );
  const cwd = withTempDir(t, 'knolo-freshness-bom-repeat-out-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir);
  const source = path.join(docsDir, 'claims.json');
  writeFileSync(source, `${JSON.stringify([BOM_CLAIMS[0]], null, 2)}\n`);
  const output = path.join(docsDir, 'receipt.json');
  const run = (out) =>
    runFreshnessCli(
      ['./docs', '--as-of', '2026-12-27', '--out', out],
      { core, cwd, print: () => {} }
    );

  const first = await run(output);
  assert.equal(first.exitCode, 0);
  const receipt = readFileSync(output, 'utf8');
  writeFileSync(output, `${UTF8_BOM}${receipt}`);
  const repeated = await run(output);
  assert.equal(repeated.exitCode, 0);
  assert.equal(readFileSync(output, 'utf8'), receipt);

  const sourceText = readFileSync(source, 'utf8');
  writeFileSync(source, `${UTF8_BOM}${sourceText}`);
  await assert.rejects(run(source), /Refusing to overwrite source file/);
  assert.equal(readFileSync(source, 'utf8'), `${UTF8_BOM}${sourceText}`);

  writeFileSync(output, `${UTF8_BOM}${UTF8_BOM}${receipt}`);
  await assert.rejects(run(output), /Refusing to overwrite source file/);
  assert.equal(
    readFileSync(output, 'utf8'),
    `${UTF8_BOM}${UTF8_BOM}${receipt}`
  );
});
