import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { access, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runReceiptCli } from '../bin/receipt.mjs';
import { cachePath } from '../bin/registry/lockfile.mjs';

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

function imageWith(text = 'billing note') {
  return core.createKnowledgeImageV5({
    actor: 'receipt-test',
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

function queryReceipt(image) {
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

function evidenceReceipt(image) {
  const body = {
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: 'er_0123456789abcdef01234567',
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

async function layout() {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-'));
  const home = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-home-'));
  return { cwd, home };
}

test('export writes a bundle that verifies against the image file', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir, { recursive: true });
    await writeFile(
      path.join(auditDir, `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const lines = [];
    await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--pack-ref',
        'hiveforensicsai/refund-notes@1.0.0',
        '--out',
        'refund.receipt.json',
      ],
      { core, cwd, homeDir: home, print: (line) => lines.push(line) }
    );
    const bundle = JSON.parse(
      await readFile(path.join(cwd, 'refund.receipt.json'), 'utf8')
    );
    assert.equal(bundle.pack.reference, 'hiveforensicsai/refund-notes@1.0.0');
    assert.equal(bundle.receipt.caller.agentId, 'mcp');
    const report = await runReceiptCli(
      ['verify', 'refund.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.ok, true);
    assert.equal(report.integrity, 'record-and-replay');
    assert.equal(lines.length, 1);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('redacted export drops the caller and still verifies', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--redact',
        '--out',
        'redacted.receipt.json',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    const bundle = JSON.parse(
      await readFile(path.join(cwd, 'redacted.receipt.json'), 'utf8')
    );
    assert.equal(bundle.redacted.caller, true);
    assert.equal(bundle.receipt.caller, undefined);
    assert.equal(bundle.receipt.recordDigest, undefined);
    assert.match(bundle.receipt.query, /billing/);
    const report = await runReceiptCli(
      ['verify', 'redacted.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.redactedCaller, true);
    assert.equal(report.decision, 'allow');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('config mismatch and a missing evidence principal write nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = evidenceReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const config = {
      agentId: 'mcp',
      auditDir: path.join(cwd, 'audit'),
      mounts: [
        {
          id: 'skills',
          path: path.join(cwd, 'skills.v5'),
          sha256: sha256(image.bytes),
          stateRoot: image.stateRoot,
          policyPath: path.join(cwd, 'policy.json'),
          agents: ['mcp'],
          principal: 'box:reader',
        },
      ],
    };
    await writeFile(
      path.join(cwd, 'knolo-mcp.json'),
      `${JSON.stringify(config)}\n`
    );
    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            receipt.receiptId,
            '--config',
            'knolo-mcp.json',
            '--out',
            'missing.receipt.json',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /needs --principal/
    );
    await assert.rejects(
      () => readFile(path.join(cwd, 'missing.receipt.json'), 'utf8'),
      { code: 'ENOENT' }
    );
    const report = await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--config',
        'knolo-mcp.json',
        '--principal',
        'box:reader',
        '--out',
        'evidence.receipt.json',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.type, 'knolo-mcp-evidence-receipt-v1');
    const verified = await runReceiptCli(
      ['verify', 'evidence.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(verified.toolReplayed, false);

    const badPolicy = { version: 1, default: 'allow', rules: [] };
    await writeFile(
      path.join(cwd, 'bad-policy.json'),
      `${JSON.stringify(badPolicy)}\n`
    );
    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            receipt.receiptId,
            '--config',
            'knolo-mcp.json',
            '--policy',
            'bad-policy.json',
            '--principal',
            'box:reader',
            '--out',
            'bad.receipt.json',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /Nothing was written/
    );
    await assert.rejects(
      () => readFile(path.join(cwd, 'bad.receipt.json'), 'utf8'),
      { code: 'ENOENT' }
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('verify reads publisher/slug@version from the lockfile cache', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    const digest = sha256(image.bytes);
    const cached = cachePath(home, digest);
    await mkdir(path.dirname(cached), { recursive: true });
    await writeFile(cached, image.bytes);
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      `${JSON.stringify({
        packs: {
          'hiveforensicsai/refund-notes': {
            version: '1.0.0',
            sha256: digest,
            stateRoot: image.stateRoot,
          },
        },
      })}\n`
    );
    await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--pack-ref',
        'hiveforensicsai/refund-notes@1.0.0',
        '--out',
        'refund.receipt.json',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    const report = await runReceiptCli(
      [
        'verify',
        'refund.receipt.json',
        '--pack',
        'hiveforensicsai/refund-notes@1.0.0',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.byteSha256, digest);
    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'verify',
            'refund.receipt.json',
            '--pack',
            'https://example.test/skills.v5',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /does not contact a registry/
    );
    const source = await readFile(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../bin/receipt.mjs'
      ),
      'utf8'
    );
    assert.equal(source.includes('@knolo/box'), false);
    assert.equal(source.includes('@knolo/mcp'), false);
    assert.equal(source.includes('runHubAdd'), false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('receipt help says a receipt is an integrity check', () => {
  const result = spawnSync(process.execPath, [cliPath, 'receipt', '--help'], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /A receipt is an integrity check/);
  assert.match(result.stdout, /does not contact a registry/);
  assert.match(result.stdout, /does not replay the tool/);
  assert.match(result.stdout, /knolo-verified-answer-v1/);
  assert.match(result.stdout, /does not cover an answer sentence/);
});

async function exportQuery(cwd, home, { packRef = true } = {}) {
  const image = imageWith();
  const receipt = queryReceipt(image);
  await mkdir(path.join(cwd, 'audit'));
  await writeFile(
    path.join(cwd, 'audit', `${receipt.receiptId}.json`),
    `${JSON.stringify(receipt)}\n`
  );
  await writeFile(path.join(cwd, 'policy.json'), `${JSON.stringify(policy)}\n`);
  await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
  const args = [
    'export',
    receipt.receiptId,
    '--audit-dir',
    'audit',
    '--policy',
    'policy.json',
    '--out',
    'refund.receipt.json',
  ];
  if (packRef) args.push('--pack-ref', 'hiveforensicsai/refund-notes@1.0.0');
  await runReceiptCli(args, { core, cwd, homeDir: home, print: () => {} });
  return image;
}

test('cite prints a verified answer and leaves the bundle unchanged', async () => {
  const { cwd, home } = await layout();
  try {
    await exportQuery(cwd, home);
    const bundlePath = path.join(cwd, 'refund.receipt.json');
    const before = await readFile(bundlePath);
    const lines = [];
    const answer = await runReceiptCli(
      ['cite', 'refund.receipt.json', '--pack', 'skills.v5', '--out', 'answer.json'],
      { core, cwd, homeDir: home, print: (line) => lines.push(line) }
    );
    assert.equal(answer.version, 'knolo-verified-answer-v1');
    assert.equal(answer.bundleSha256, `sha256-${sha256(before)}`);
    assert.equal(answer.pack.byteSha256, sha256(await readFile(path.join(cwd, 'skills.v5'))));
    assert.match(answer.pack.stateRoot, /^sha256-[a-f0-9]{64}$/);
    assert.equal(answer.pack.reference, 'hiveforensicsai/refund-notes@1.0.0');
    assert.equal(answer.receipt, undefined);
    assert.notEqual(answer.version, 'knolo-receipt-bundle-v1');
    assert.equal((await readFile(bundlePath)).equals(before), true);
    const written = JSON.parse(await readFile(path.join(cwd, 'answer.json'), 'utf8'));
    assert.deepEqual(written, answer);
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).version, 'knolo-verified-answer-v1');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('cite omits reference when the bundle has none', async () => {
  const { cwd, home } = await layout();
  try {
    await exportQuery(cwd, home, { packRef: false });
    const answer = await runReceiptCli(
      ['cite', 'refund.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(Object.hasOwn(answer.pack, 'reference'), false);
    assert.equal(answer.version, 'knolo-verified-answer-v1');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('cite exits non-zero and writes nothing when the bundle is tampered', async () => {
  const { cwd, home } = await layout();
  try {
    await exportQuery(cwd, home);
    const bundlePath = path.join(cwd, 'refund.receipt.json');
    const original = await readFile(bundlePath, 'utf8');
    await writeFile(bundlePath, original.replace('billing', 'billinx'));
    const result = spawnSync(
      process.execPath,
      [
        cliPath,
        'receipt',
        'cite',
        'refund.receipt.json',
        '--pack',
        'skills.v5',
        '--out',
        'answer.json',
      ],
      { cwd, encoding: 'utf8' }
    );
    assert.notEqual(result.status, 0, result.stdout);
    assert.equal(result.stdout, '');
    await assert.rejects(access(path.join(cwd, 'answer.json')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export writes bundles and a manifest for a mixed audit dir', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const query = queryReceipt(image);
    const evidence = evidenceReceipt(image);
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir, { recursive: true });
    await writeFile(
      path.join(auditDir, `${query.receiptId}.json`),
      `${JSON.stringify(query)}\n`
    );
    await writeFile(
      path.join(auditDir, `${evidence.receiptId}.json`),
      `${JSON.stringify(evidence)}\n`
    );
    await writeFile(
      path.join(auditDir, 'session.json'),
      `${JSON.stringify({ version: 'knolo-session-v1', id: 's1' })}\n`
    );
    await writeFile(path.join(auditDir, 'broken.json'), '{not json');
    await writeFile(path.join(auditDir, 'notes.txt'), 'not a record\n');
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const lines = [];
    const manifest = await runReceiptCli(
      [
        'export-batch',
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--principal',
        'box:reader',
        '--out-dir',
        'bundles',
      ],
      { core, cwd, homeDir: home, print: (line) => lines.push(line) }
    );
    assert.equal(manifest.version, 'knolo-receipt-bundle-manifest-v1');
    assert.equal(manifest.redactedCaller, false);
    assert.deepEqual(
      manifest.exported.map((entry) => entry.receiptId).sort(),
      [evidence.receiptId, query.receiptId].sort()
    );
    assert.deepEqual(
      manifest.skipped.map((entry) => entry.file).sort(),
      ['broken.json', 'session.json']
    );
    const onDisk = JSON.parse(
      await readFile(path.join(cwd, 'bundles', 'manifest.json'), 'utf8')
    );
    assert.deepEqual(onDisk, manifest);
    const report = await runReceiptCli(
      [
        'verify',
        path.join('bundles', `${query.receiptId}.bundle.json`),
        '--pack',
        'skills.v5',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.ok, true);
    assert.equal(JSON.parse(lines[0]).exported, 2);
    assert.equal(JSON.parse(lines[0]).skipped, 2);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export of an empty audit dir writes an empty manifest', async () => {
  const { cwd, home } = await layout();
  try {
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    const manifest = await runReceiptCli(
      [
        'export-batch',
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--out-dir',
        'bundles',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.deepEqual(manifest.exported, []);
    assert.deepEqual(manifest.skipped, []);
    assert.deepEqual(await readdir(path.join(cwd, 'bundles')), [
      'manifest.json',
    ]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export failure writes nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const other = imageWith('other billing note');
    const receipt = queryReceipt(image);
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir, { recursive: true });
    await writeFile(
      path.join(auditDir, `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'other.v5'), other.bytes);
    const config = {
      agentId: 'mcp',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: path.join(cwd, 'other.v5'),
          sha256: sha256(other.bytes),
          stateRoot: other.stateRoot,
          policyPath: path.join(cwd, 'policy.json'),
          agents: ['mcp'],
          principal: 'box:reader',
        },
      ],
    };
    await writeFile(
      path.join(cwd, 'knolo-mcp.json'),
      `${JSON.stringify(config)}\n`
    );
    await assert.rejects(
      () =>
        runReceiptCli(
          ['export-batch', '--config', 'knolo-mcp.json', '--out-dir', 'bundles'],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /does not match the mounted image/
    );
    await assert.rejects(access(path.join(cwd, 'bundles')), { code: 'ENOENT' });
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export honors --redact and the bundles still verify', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir, { recursive: true });
    await writeFile(
      path.join(auditDir, `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const manifest = await runReceiptCli(
      [
        'export-batch',
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--redact',
        '--out-dir',
        'bundles',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(manifest.redactedCaller, true);
    const bundle = JSON.parse(
      await readFile(
        path.join(cwd, 'bundles', `${receipt.receiptId}.bundle.json`),
        'utf8'
      )
    );
    assert.equal(bundle.redacted.caller, true);
    assert.equal(bundle.receipt.caller, undefined);
    assert.equal(bundle.receipt.recordDigest, undefined);
    const report = await runReceiptCli(
      [
        'verify',
        path.join('bundles', `${receipt.receiptId}.bundle.json`),
        '--pack',
        'skills.v5',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.ok, true);
    assert.equal(report.redactedCaller, true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
