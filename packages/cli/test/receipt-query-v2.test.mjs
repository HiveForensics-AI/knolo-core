import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { runReceiptCli } from '../bin/receipt.mjs';

const core = await import(
  pathToFileURL(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../core/dist/index.js'
    )
  ).href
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

function receipt(image, version) {
  const plan = {
    version: 2,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 5,
    textQuery: {
      mode: 'all',
      terms: [{ text: 'caf\u00e9', phrase: false }],
      rank: 'relevance',
      matcher: 'unicode-nfkc-v2',
    },
  };
  const queryResult = core.queryKnowledgeImageV5(image, plan);
  const authorization = core.evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const body = {
    version,
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-12T00:00:00.000Z',
    imageId: 'menu',
    byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    query: 'caf\u00e9',
    match: 'all',
    hitCount: authorization.allowedHits.length,
    queryResult,
    authorization,
    returned: [],
  };
  return {
    ...body,
    recordDigest: core.digestDomain(
      'openclaw-query-receipt',
      core.canonicalCbor(body)
    ),
  };
}

async function exported(version) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-v2-'));
  const home = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-v2-home-'));
  const image = core.createKnowledgeImageV5({
    actor: 'receipt-v2-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('Le cafe\u0301 ouvre.'),
        meta: { path: 'menu.md' },
      },
    ],
  });
  const record = receipt(image, version);
  await mkdir(path.join(cwd, 'audit'));
  await writeFile(
    path.join(cwd, 'audit', record.receiptId + '.json'),
    JSON.stringify(record) + '\n'
  );
  await writeFile(path.join(cwd, 'policy.json'), JSON.stringify(policy));
  await writeFile(path.join(cwd, 'menu.v5'), image.bytes);
  const options = { core, cwd, homeDir: home, print: () => {} };
  const run = (args) => runReceiptCli(args, options);
  const cleanup = async () => {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  };
  return { cwd, run, record, cleanup };
}

test('export and verify accept an openclaw-knolo-query-v2 receipt', async () => {
  const { cwd, run, record, cleanup } = await exported(
    'openclaw-knolo-query-v2'
  );
  try {
    assert.equal(record.queryResult.hits.length, 1);
    await run([
      'export',
      record.receiptId,
      '--audit-dir',
      'audit',
      '--policy',
      'policy.json',
      '--out',
      'menu.receipt.json',
    ]);
    const bundle = JSON.parse(
      await readFile(path.join(cwd, 'menu.receipt.json'), 'utf8')
    );
    assert.equal(bundle.type, 'openclaw-knolo-query-v2');
    const report = await run([
      'verify',
      'menu.receipt.json',
      '--pack',
      'menu.v5',
    ]);
    assert.equal(report.ok, true);
    assert.equal(report.type, 'openclaw-knolo-query-v2');
  } finally {
    await cleanup();
  }
});

test('a v1 receipt that carries the v2 matcher does not verify', async () => {
  const { run, record, cleanup } = await exported('openclaw-knolo-query-v1');
  try {
    await assert.rejects(
      (async () => {
        await run([
          'export',
          record.receiptId,
          '--audit-dir',
          'audit',
          '--policy',
          'policy.json',
          '--out',
          'menu.receipt.json',
        ]);
        await run(['verify', 'menu.receipt.json', '--pack', 'menu.v5']);
      })(),
      /version does not match the text query matcher/
    );
  } finally {
    await cleanup();
  }
});

test('cite and export --all accept openclaw-knolo-query-v2 receipts', async () => {
  const { cwd, run, record, cleanup } = await exported(
    'openclaw-knolo-query-v2'
  );
  try {
    const outDir = path.join(cwd, 'exported-all');
    await run([
      'export',
      '--all',
      '--audit-dir',
      'audit',
      '--policy',
      'policy.json',
      '--out',
      outDir,
    ]);
    const exportedFile = path.join(outDir, `${record.receiptId}.receipt.json`);
    const bundle = JSON.parse(await readFile(exportedFile, 'utf8'));
    assert.equal(bundle.type, 'openclaw-knolo-query-v2');
    const verified = await run(['verify', exportedFile, '--pack', 'menu.v5']);
    assert.equal(verified.ok, true);
    assert.equal(verified.type, 'openclaw-knolo-query-v2');
    const cited = await run(['cite', exportedFile, '--pack', 'menu.v5']);
    assert.equal(cited.version, 'knolo-verified-answer-v1');
    assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
    assert.equal(cited.pack.stateRoot, bundle.pack.stateRoot);
  } finally {
    await cleanup();
  }
});
