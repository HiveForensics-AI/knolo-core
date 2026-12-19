import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runReceiptCli } from '../bin/receipt.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const core = await import(
  pathToFileURL(path.resolve(here, '../../core/dist/index.js')).href
);
const cliPath = path.resolve(here, '../bin/knolo.mjs');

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

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = stable(value[key]);
    }
    return sorted;
  }
  return value;
}

function imageWith(text) {
  return core.createKnowledgeImageV5({
    actor: 'receipt-summary-test',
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

function queryReceipt(
  image,
  id,
  expression = 'FROM chunk SEARCH "billing" LIMIT 5'
) {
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
    receiptId: id,
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: 'run-1' },
    query: expression,
    match: authorization.allowedHits.length > 0 ? 'all' : 'none',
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

function evidenceReceipt(image, id) {
  const body = {
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: id,
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    tool: 'knolo_cortex_verify',
    graphSha256: null,
    outcome: { ok: true, status: 'SATISFIED' },
  };
  return {
    ...body,
    recordDigest: createHash('sha256')
      .update(JSON.stringify(stable(body)))
      .digest('hex'),
  };
}

// Two images. Image A has three query receipts and one evidence receipt.
// Image B has one query receipt. One A query receipt is exported redacted.
async function fixture() {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-summary-'));
  const home = await mkdtemp(
    path.join(tmpdir(), 'knolo-receipt-summary-home-')
  );
  const a = imageWith('billing note');
  const b = imageWith('refund policy');
  await writeFile(path.join(cwd, 'a.v5'), a.bytes);
  await writeFile(path.join(cwd, 'b.v5'), b.bytes);
  await writeFile(path.join(cwd, 'policy.json'), JSON.stringify(policy));
  await mkdir(path.join(cwd, 'audit'));
  await mkdir(path.join(cwd, 'bundles'));
  const records = [
    ['a', queryReceipt(a, 'qr_000000000000000000000001')],
    [
      'a',
      queryReceipt(
        a,
        'qr_000000000000000000000002',
        'FROM chunk SEARCH "billing note" LIMIT 5'
      ),
    ],
    ['a', queryReceipt(a, 'qr_000000000000000000000003')],
    ['a', evidenceReceipt(a, 'er_000000000000000000000001')],
    [
      'b',
      queryReceipt(
        b,
        'qr_000000000000000000000004',
        'FROM chunk SEARCH "refund" LIMIT 5'
      ),
    ],
  ];
  const run = (args) =>
    runReceiptCli(args, { core, cwd, homeDir: home, print: () => {} });
  for (const [, record] of records) {
    await writeFile(
      path.join(cwd, 'audit', record.receiptId + '.json'),
      JSON.stringify(record)
    );
  }
  const names = [
    'q1.receipt.json',
    'q2.receipt.json',
    'q3-redacted.receipt.json',
    'e1.receipt.json',
    'b1.receipt.json',
  ];
  for (let i = 0; i < records.length; i += 1) {
    const [, record] = records[i];
    const args = [
      'export',
      record.receiptId,
      '--audit-dir',
      'audit',
      '--policy',
      'policy.json',
    ];
    if (record.receiptId.startsWith('er_'))
      args.push('--principal', 'box:reader');
    if (names[i].includes('redacted')) args.push('--redact');
    args.push('--out', path.join('bundles', names[i]));
    await run(args);
  }
  return { cwd, home, a, b, run, names };
}

function cli(cwd, home, args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
}

async function cleanup(f) {
  await rm(f.cwd, { recursive: true, force: true });
  await rm(f.home, { recursive: true, force: true });
}

test('summary verifies a directory of query and evidence bundles and counts them', async () => {
  const f = await fixture();
  try {
    let printed = '';
    const report = await runReceiptCli(
      ['summary', 'bundles', '--pack', 'a.v5', '--pack', 'b.v5'],
      { core, cwd: f.cwd, homeDir: f.home, print: (text) => (printed = text) }
    );
    assert.equal(report.version, 'knolo-receipt-summary-v1');
    assert.equal(report.ok, true);
    assert.equal(report.checked, 5);
    assert.equal(report.verified, 5);
    assert.equal(report.failed, 0);
    assert.equal(report.query, 4);
    assert.equal(report.evidence, 1);
    assert.equal(report.redactedCaller, 1);
    assert.equal(report.callerPresent, 4);
    assert.equal(report.queryTextPresent, 4);
    assert.deepEqual(report.decisions, { allow: 4 });
    assert.deepEqual(report.evidenceOutcomes, { SATISFIED: 1 });
    assert.deepEqual(report.principals, { 'box:reader': 5 });
    assert.equal(report.packs.length, 2);
    assert.equal(report.duplicates, 0);
    assert.deepEqual(
      report.results.map((r) => r.file),
      f.names.map((n) => path.join('bundles', n)).sort()
    );
    const evidence = report.results.find(
      (r) => r.type === 'knolo-mcp-evidence-receipt-v1'
    );
    assert.equal(evidence.toolReplayed, false);
    assert.equal(evidence.tool, 'knolo_cortex_verify');
    assert.deepEqual(JSON.parse(printed), report);
    assert.match(report.note, /does not mean a claim is proven/);
  } finally {
    await cleanup(f);
  }
});

test('summary reports tampered, mismatched, and unreadable bundles and exits 1', async () => {
  const f = await fixture();
  try {
    const q1 = path.join(f.cwd, 'bundles', 'q1.receipt.json');
    const tampered = JSON.parse(await readFile(q1, 'utf8'));
    tampered.receipt.query = 'FROM chunk SEARCH "salary" LIMIT 5';
    await writeFile(q1, JSON.stringify(tampered, null, 2) + '\n');
    await writeFile(
      path.join(f.cwd, 'bundles', 'broken.receipt.json'),
      '{not json'
    );
    await writeFile(
      path.join(f.cwd, 'bundles', 'manifest.json'),
      JSON.stringify({
        version: 'knolo-receipt-export-manifest-v1',
        entries: [],
      })
    );
    await mkdir(path.join(f.cwd, 'bundles', 'nested'));
    await writeFile(path.join(f.cwd, 'bundles', 'notes.txt'), 'ignore me');

    // Only image A is supplied, so the B bundle has no matching pack.
    const result = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles',
      '--pack',
      'a.v5',
    ]);
    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, false);
    assert.equal(report.checked, 6);
    assert.equal(report.failed, 3);
    assert.equal(report.verified, 3);
    const byFile = Object.fromEntries(
      report.results.map((r) => [path.basename(r.file), r])
    );
    assert.equal(byFile['q1.receipt.json'].ok, false);
    assert.match(byFile['broken.receipt.json'].error, /invalid JSON/);
    assert.equal(byFile['b1.receipt.json'].ok, false);
    assert.match(byFile['b1.receipt.json'].error, /No --pack image matches/);
    assert.deepEqual(
      report.skipped.map((s) => [path.basename(s.file), s.reason]).sort(),
      [
        ['manifest.json', 'not-a-receipt-bundle'],
        ['nested', 'directory'],
        ['notes.txt', 'non-json'],
      ]
    );
  } finally {
    await cleanup(f);
  }
});

test('summary fails closed on an empty set unless --allow-empty is given', async () => {
  const f = await fixture();
  try {
    await mkdir(path.join(f.cwd, 'empty'));
    const empty = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'empty',
      '--pack',
      'a.v5',
    ]);
    assert.equal(empty.status, 1);
    assert.equal(JSON.parse(empty.stdout).checked, 0);
    const allowed = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'empty',
      '--pack',
      'a.v5',
      '--allow-empty',
    ]);
    assert.equal(allowed.status, 0, allowed.stderr);
    assert.equal(JSON.parse(allowed.stdout).ok, true);
  } finally {
    await cleanup(f);
  }
});

test('summary marks duplicate receipts, dedups repeated paths, and accepts a BOM', async () => {
  const f = await fixture();
  try {
    await copyFile(
      path.join(f.cwd, 'bundles', 'q2.receipt.json'),
      path.join(f.cwd, 'bundles', 'q2-copy.receipt.json')
    );
    const q3 = path.join(f.cwd, 'bundles', 'q3-redacted.receipt.json');
    const bytes = await readFile(q3);
    await writeFile(
      q3,
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes])
    );
    const result = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles',
      'bundles/q2.receipt.json',
      './bundles',
      '--pack',
      'a.v5',
      '--pack',
      'b.v5',
    ]);
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.checked, 6);
    assert.equal(report.duplicates, 1);
    assert.equal(report.results.filter((r) => r.duplicateReceipt).length, 1);
    const redacted = report.results.find((r) =>
      r.file.endsWith('q3-redacted.receipt.json')
    );
    assert.equal(redacted.ok, true);
    assert.equal(redacted.redactedCaller, true);
    assert.equal(
      redacted.bundleSha256,
      'sha256-' +
        sha256(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes]))
    );
  } finally {
    await cleanup(f);
  }
});

test('summary skips symlinks inside a directory and refuses a symlink named directly', async (t) => {
  const f = await fixture();
  try {
    try {
      await symlink(
        path.join(f.cwd, 'bundles', 'q1.receipt.json'),
        path.join(f.cwd, 'bundles', 'link.receipt.json')
      );
    } catch {
      t.skip('symlinks are not available');
      return;
    }
    const dir = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles',
      '--pack',
      'a.v5',
      '--pack',
      'b.v5',
    ]);
    assert.equal(dir.status, 0, dir.stderr);
    const report = JSON.parse(dir.stdout);
    assert.equal(report.checked, 5);
    assert.ok(report.skipped.some((s) => s.reason === 'symlink'));
    const direct = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles/link.receipt.json',
      '--pack',
      'a.v5',
    ]);
    assert.equal(direct.status, 1);
    assert.match(direct.stderr, /symbolic link/);
  } finally {
    await cleanup(f);
  }
});

test('summary --out writes a new file, refuses to overwrite, and writes nothing on usage errors', async () => {
  const f = await fixture();
  try {
    const ok = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles',
      '--pack',
      'a.v5',
      '--pack',
      'b.v5',
      '--out',
      'summary.json',
    ]);
    assert.equal(ok.status, 0, ok.stderr);
    const written = await readFile(path.join(f.cwd, 'summary.json'), 'utf8');
    assert.equal(written, ok.stdout);
    const again = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles',
      '--pack',
      'a.v5',
      '--out',
      'summary.json',
    ]);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /Refusing to overwrite/);
    assert.equal(
      await readFile(path.join(f.cwd, 'summary.json'), 'utf8'),
      written
    );

    for (const args of [
      ['receipt', 'summary', 'bundles'],
      ['receipt', 'summary', '--pack', 'a.v5'],
      ['receipt', 'summary', 'bundles', '--pack', 'a.v5', '--bogus'],
      ['receipt', 'summary', 'bundles', '--pack', 'https://example.com/a.v5'],
      ['receipt', 'summary', 'missing-dir', '--pack', 'a.v5'],
      ['receipt', 'summary', 'bundles', '--pack', 'missing.v5'],
      ['receipt', 'summary', 'bundles', '--pack', 'policy.json'],
    ]) {
      const bad = cli(f.cwd, f.home, args);
      assert.equal(bad.status, 1, args.join(' '));
      assert.equal(bad.stdout, '', args.join(' '));
    }
  } finally {
    await cleanup(f);
  }
});

test('summary resolves publisher/slug@version through the lockfile cache without a registry', async () => {
  const f = await fixture();
  try {
    const { cachePath } = await import('../bin/registry/lockfile.mjs');
    const digestA = sha256(f.a.bytes);
    const target = cachePath(f.home, digestA);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, f.a.bytes);
    await writeFile(
      path.join(f.cwd, 'knolo.lock.json'),
      JSON.stringify({
        packs: {
          'acme/skills': {
            version: '1.0.0',
            sha256: digestA,
            stateRoot: f.a.stateRoot,
          },
        },
      })
    );
    const result = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles/q2.receipt.json',
      '--pack',
      'acme/skills@1.0.0',
    ]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).verified, 1);
    const wrong = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles/q2.receipt.json',
      '--pack',
      'acme/skills@2.0.0',
    ]);
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /Lockfile pins/);
  } finally {
    await cleanup(f);
  }
});

test('existing receipt verify and cite behavior is unchanged', async () => {
  const f = await fixture();
  try {
    const v = cli(f.cwd, f.home, [
      'receipt',
      'verify',
      'bundles/q1.receipt.json',
      '--pack',
      'a.v5',
    ]);
    assert.equal(v.status, 0, v.stderr);
    assert.equal(JSON.parse(v.stdout).ok, true);
    const c = cli(f.cwd, f.home, [
      'receipt',
      'cite',
      'bundles/q1.receipt.json',
      '--pack',
      'a.v5',
    ]);
    assert.equal(c.status, 0, c.stderr);
    assert.equal(JSON.parse(c.stdout).version, 'knolo-verified-answer-v1');
  } finally {
    await cleanup(f);
  }
});

test('summary bundleSha256 matches the hash that knolo receipt cite reports', async () => {
  const f = await fixture();
  try {
    const s = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles/q1.receipt.json',
      '--pack',
      'a.v5',
    ]);
    const c = cli(f.cwd, f.home, [
      'receipt',
      'cite',
      'bundles/q1.receipt.json',
      '--pack',
      'a.v5',
    ]);
    assert.equal(s.status, 0, s.stderr);
    assert.equal(c.status, 0, c.stderr);
    assert.equal(
      JSON.parse(s.stdout).results[0].bundleSha256,
      JSON.parse(c.stdout).bundleSha256
    );
  } finally {
    await cleanup(f);
  }
});

test('summary fails an explicitly named file that is not a bundle, and reports a receipt that fails replay', async () => {
  const f = await fixture();
  try {
    await writeFile(
      path.join(f.cwd, 'other.json'),
      JSON.stringify({ version: 'something-else' })
    );
    const other = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'other.json',
      '--pack',
      'a.v5',
    ]);
    assert.equal(other.status, 1);
    assert.match(
      JSON.parse(other.stdout).results[0].error,
      /Unsupported receipt bundle version/
    );

    const e1 = path.join(f.cwd, 'bundles', 'e1.receipt.json');
    const ev = JSON.parse(await readFile(e1, 'utf8'));
    ev.receipt.outcome = { ok: false, status: 'FAILED' };
    await writeFile(e1, JSON.stringify(ev, null, 2) + '\n');
    const bad = cli(f.cwd, f.home, [
      'receipt',
      'summary',
      'bundles/e1.receipt.json',
      '--pack',
      'a.v5',
    ]);
    assert.equal(bad.status, 1);
    const report = JSON.parse(bad.stdout);
    assert.equal(report.failed, 1);
    assert.equal(report.results[0].ok, false);
  } finally {
    await cleanup(f);
  }
});
