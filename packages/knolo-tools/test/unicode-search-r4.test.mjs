import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  foldUnicodeNfkcCasefoldV2,
  queryKnowledgeImageV5,
} from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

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
const caller = { agentId: 'helper' };

async function serviceFor(text) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-streamsafe-'));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir, { recursive: true });
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('see ' + text + ' end'),
        meta: { path: 'a.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'a.v5');
  await writeFile(imagePath, image.bytes);
  const service = await KnoloOpenClawService.create({
    auditDir,
    textMatcher: 'unicode-nfkc-v2',
    mounts: [
      {
        id: 'a',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['helper'],
        principal: 'box:reader',
      },
    ],
  });
  return { root, auditDir, service, image };
}

const x = 'a' + '\u0316'.repeat(29) + '\u0345\u0301';

test('r4 M1: a search word is folded once, or rejected, never folded twice', async () => {
  const once = foldUnicodeNfkcCasefoldV2(x);
  assert.notEqual(foldUnicodeNfkcCasefoldV2(once), once);
  const { root, auditDir, service } = await serviceFor(x);
  try {
    // A folded word that has no caller word behind it cannot be run once, so
    // the search is rejected (before, the core folded the folded word again
    // and matched text that the query does not spell).
    for (const query of ['p\u00A8' + x, 'p\u00A8' + x + ' or cafe']) {
      await assert.rejects(
        () => service.search({ query }, caller),
        (error) => error.code === 'QUERY_INVALID',
        JSON.stringify(query)
      );
    }
    // Words the caller wrote, with separators the host also knows or not.
    for (const query of [
      x,
      '"' + x + '"',
      x + ' ' + x,
      'p\u00A0' + x,
      'p\u0085' + x,
      x + '\u0085',
      '\u0085' + x,
      '\u00ad' + x,
      x + ' or p\u00A8q',
    ]) {
      const result = await service.search({ query }, caller);
      assert.equal(result.hits.length, 1, JSON.stringify(query));
      const receiptId = result.receipts[0].receiptId;
      await service.verifyReceipt(receiptId);
      const receipt = JSON.parse(
        await readFile(path.join(auditDir, receiptId + '.json'), 'utf8')
      );
      if (query.startsWith('"'))
        assert.equal(receipt.queryResult.plan.textQuery.terms[0].phrase, true);
      // Every plan term folds once to a word of the folded query.
      for (const term of receipt.queryResult.plan.textQuery.terms)
        assert.ok(
          foldUnicodeNfkcCasefoldV2(foldUnicodeNfkcCasefoldV2(query)).includes(
            foldUnicodeNfkcCasefoldV2(term.text)
          ) ||
            foldUnicodeNfkcCasefoldV2(query).includes(
              foldUnicodeNfkcCasefoldV2(term.text)
            ),
          JSON.stringify(query)
        );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

async function forgeReceipt(service, auditDir, image, terms, queryText) {
  const result = await service.search({ query: 'cafe' }, caller);
  const id = result.receipts[0].receiptId;
  const file = path.join(auditDir, id + '.json');
  const { recordDigest, ...record } = JSON.parse(await readFile(file, 'utf8'));
  void recordDigest;
  const queryResult = queryKnowledgeImageV5(image, {
    ...record.queryResult.plan,
    textQuery: { ...record.queryResult.plan.textQuery, terms },
  });
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const forged = {
    ...record,
    query: queryText,
    queryResult,
    authorization,
    hitCount: authorization.allowedHits.length,
    match: authorization.allowedHits.length ? 'all' : 'none',
    returned: [],
  };
  forged.recordDigest = digestDomain(
    'openclaw-query-receipt',
    canonicalCbor(
      Object.fromEntries(
        Object.entries(forged).filter(([k]) => k !== 'recordDigest')
      )
    )
  );
  await writeFile(file, JSON.stringify(forged));
  return id;
}

test('r4 M3: the service rejects a recorded query that does not name the plan terms', async () => {
  const { root, auditDir, service, image } = await serviceFor('cafe');
  try {
    const term = (text) => ({ text, phrase: false });
    // Controls: the same forgery path with the honest term verifies.
    const ok = await forgeReceipt(
      service,
      auditDir,
      image,
      [term('cafe')],
      'Le CAFE'
    );
    await service.verifyReceipt(ok);
    for (const [terms, query] of [
      [[term('cafe')], 'refund policy'],
      [[term('\u00ad')], 'refund policy'],
      [[term('\u200b')], '\u200b'],
      [[term('cafe'), term('\u00ad')], 'cafe'],
      [[term('E')], 'e\u0301'],
    ]) {
      const id = await forgeReceipt(service, auditDir, image, terms, query);
      await assert.rejects(
        () => service.verifyReceipt(id),
        /query text|does not match/i,
        JSON.stringify([terms, query])
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('M4: @knolo/tools declarations compile with skipLibCheck: false against a legacy @knolo/core stub', async () => {
  const require = createRequire(import.meta.url);
  const tscBin = require.resolve('typescript/bin/tsc');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-skiplib-'));
  try {
    const toolsDistDir = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../dist'
    );
    // Copy @knolo/tools .d.ts files into the temp node_modules so NodeNext
    // resolves '@knolo/core' against the legacy stub in dir/node_modules
    // rather than walking up to the workspace's own @knolo/core.
    const toolsPkgDir = path.join(dir, 'node_modules', '@knolo', 'tools');
    const legacyCoreDir = path.join(dir, 'node_modules', '@knolo', 'core');
    await mkdir(toolsPkgDir, { recursive: true });
    await mkdir(legacyCoreDir, { recursive: true });
    await writeFile(
      path.join(toolsPkgDir, 'package.json'),
      JSON.stringify({
        name: '@knolo/tools',
        version: '0.2.4',
        type: 'module',
        types: 'index.d.ts',
      })
    );
    await writeFile(
      path.join(toolsPkgDir, 'index.d.ts'),
      await readFile(path.join(toolsDistDir, 'index.d.ts'))
    );
    await writeFile(
      path.join(toolsPkgDir, 'receipt.d.ts'),
      await readFile(path.join(toolsDistDir, 'receipt.d.ts'))
    );
    await writeFile(
      path.join(legacyCoreDir, 'package.json'),
      JSON.stringify({
        name: '@knolo/core',
        version: '6.2.3',
        type: 'module',
        types: 'index.d.ts',
      })
    );
    // Minimal pre-PR @knolo/core declaration surface: NO KnowledgeQueryPlanV5,
    // NO KnowledgeQueryResultV5, NO KnowledgeTextQueryMatcherV1.
    await writeFile(
      path.join(legacyCoreDir, 'index.d.ts'),
      [
        "export type KnowledgeTextQueryModeV1 = 'all' | 'any' | 'partial';",
        'export type KnowledgeTextQueryTermV1 = { text: string; phrase: boolean };',
        'export type KnowledgeQueryPlanV1 = {',
        '  version: 1;',
        "  source: 'knowledge-image-v5';",
        '  kind: string | null;',
        '  filters: unknown[];',
        '  search: string | null;',
        '  limit: number;',
        '  textQuery?: { mode: KnowledgeTextQueryModeV1; terms: KnowledgeTextQueryTermV1[]; rank: "id" | "relevance" };',
        '};',
        'export type KnowledgeQueryResultV1 = {',
        '  version: 1;',
        '  stateRoot: string;',
        '  plan: KnowledgeQueryPlanV1;',
        '  planRoot: string;',
        '  hits: unknown[];',
        '  resultRoot: string;',
        '};',
        'export type KnowledgeAuthorizationResultV1 = { version: 1 };',
        'export type KnowledgeImageV5 = { stateRoot: string };',
        'export type KnowledgePolicyV1 = { version: 1 };',
        'export type KnoloReceiptBundleReportV1 = { ok: true };',
        'export type KnoloReceiptBundleV1 = { version: "knolo-receipt-bundle-v1" };',
      ].join('\n')
    );
    await writeFile(
      path.join(dir, 'consumer.ts'),
      [
        "import type { KnoloQueryReceipt, KnoloQueryReceiptV1, KnoloQueryReceiptV2, KnoloTextMatcher } from '@knolo/tools';",
        'export type Check = [KnoloQueryReceipt, KnoloQueryReceiptV1, KnoloQueryReceiptV2, KnoloTextMatcher];',
      ].join('\n')
    );
    await writeFile(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          skipLibCheck: false,
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          target: 'ES2022',
          types: [],
        },
        files: ['consumer.ts'],
      })
    );
    execFileSync(
      process.execPath,
      [tscBin, '-p', path.join(dir, 'tsconfig.json')],
      {
        stdio: 'pipe',
      }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
