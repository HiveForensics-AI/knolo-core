import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
} from '@knolo/core';

import {
  KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2,
  KnoloOpenClawService,
  OPENCLAW_KNOLO_RECEIPT_VERSION,
  OPENCLAW_KNOLO_RECEIPT_VERSION_V2,
} from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));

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

const caller = { agentId: 'helper', runId: 'run-unicode' };

async function decomposedTextService(
  extra = {},
  text = 'Re\u0301sume\u0301 du menu du cafe\u0301.'
) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-unicode-'));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir, { recursive: true });
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  // NFD text, as macOS file names, PDF extraction and NFD-normalized
  // pipelines produce.
  const image = createKnowledgeImageV5({
    actor: 'unicode-search-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'menu.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'menu.v5');
  await writeFile(imagePath, image.bytes);
  const config = {
    auditDir,
    mounts: [
      {
        id: 'menu',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['helper'],
        principal: 'box:reader',
      },
    ],
    ...extra,
  };
  const service = await KnoloOpenClawService.create(config);
  return { root, auditDir, service, config };
}

async function stored(auditDir, receiptId) {
  return JSON.parse(
    await readFile(path.join(auditDir, receiptId + '.json'), 'utf8')
  );
}

test('knolo search keeps legacy-v1 plans and v1 receipts by default', async () => {
  const { root, auditDir, service } = await decomposedTextService();
  try {
    const result = await service.search({ query: 'caf\u00e9' }, caller);
    assert.equal(result.hits.length, 0);
    const receipt = await stored(auditDir, result.receipts[0].receiptId);
    assert.equal(receipt.version, OPENCLAW_KNOLO_RECEIPT_VERSION);
    assert.equal('matcher' in receipt.queryResult.plan.textQuery, false);
    await service.verifyReceipt(receipt.receiptId);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('textMatcher unicode-nfkc-v2 matches composed queries against decomposed text', async () => {
  assert.equal(KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2, true);
  const { root, auditDir, service } = await decomposedTextService({
    textMatcher: 'unicode-nfkc-v2',
  });
  try {
    for (const query of [
      'r\u00e9sum\u00e9',
      'caf\u00e9',
      'cafe\u0301',
      'CAF\u00c9',
    ]) {
      const result = await service.search({ query }, caller);
      assert.equal(result.hits.length, 1, query);
      assert.equal(result.receipts[0].match, 'all', query);
      const receipt = await stored(auditDir, result.receipts[0].receiptId);
      assert.equal(receipt.version, OPENCLAW_KNOLO_RECEIPT_VERSION_V2, query);
      assert.equal(
        receipt.queryResult.plan.textQuery.matcher,
        'unicode-nfkc-v2',
        query
      );
      await service.verifyReceipt(receipt.receiptId);
    }
    const bare = await service.search({ query: 'cafe' }, caller);
    assert.equal(bare.hits.length, 0);
    assert.equal(bare.receipts[0].match, 'none');
    await service.verifyReceipt(bare.receipts[0].receiptId);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyReceipt rejects a receipt whose version and matcher disagree', async () => {
  const { root, auditDir, service } = await decomposedTextService({
    textMatcher: 'unicode-nfkc-v2',
  });
  try {
    const result = await service.search({ query: 'caf\u00e9' }, caller);
    const receiptId = result.receipts[0].receiptId;
    const receipt = await stored(auditDir, receiptId);
    // Relabel as v1 with a valid digest: only the version binding catches it.
    const { recordDigest, ...body } = receipt;
    assert.ok(recordDigest);
    body.version = OPENCLAW_KNOLO_RECEIPT_VERSION;
    const forged = {
      ...body,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
    };
    await writeFile(
      path.join(auditDir, receiptId + '.json'),
      JSON.stringify(forged) + '\n'
    );
    await assert.rejects(
      service.verifyReceipt(receiptId),
      /version does not match its text query matcher/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('textMatcher rejects unknown values', async () => {
  for (const textMatcher of ['unicode-nfkc-v3', 'NFKC', 2, null]) {
    await assert.rejects(
      decomposedTextService({ textMatcher }),
      /textMatcher must be 'legacy-v1' or 'unicode-nfkc-v2'/,
      String(textMatcher)
    );
  }
});

// Installs the built @knolo/tools next to an @knolo/core that lacks
// KNOWLEDGE_TEXT_QUERY_MATCHERS_V1 (as older @knolo/core releases do).
async function toolsWithOldCore() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-skew-'));
  const toolsDir = path.join(root, 'node_modules', '@knolo', 'tools');
  const coreDir = path.join(root, 'node_modules', '@knolo', 'core');
  await cp(path.join(here, '..', 'dist'), path.join(toolsDir, 'dist'), {
    recursive: true,
  });
  await writeFile(
    path.join(toolsDir, 'package.json'),
    JSON.stringify({
      name: '@knolo/tools',
      type: 'module',
      exports: { '.': './dist/index.js' },
    })
  );
  const realCore = await import('@knolo/core');
  const realUrl = import.meta.resolve('@knolo/core');
  const names = Object.keys(realCore).filter(
    (name) => name !== 'KNOWLEDGE_TEXT_QUERY_MATCHERS_V1'
  );
  await mkdir(coreDir, { recursive: true });
  await writeFile(
    path.join(coreDir, 'package.json'),
    JSON.stringify({
      name: '@knolo/core',
      version: '0.0.0-legacy',
      type: 'module',
      exports: { '.': './index.js' },
    })
  );
  await writeFile(
    path.join(coreDir, 'index.js'),
    'export { ' +
      names.join(', ') +
      ' } from ' +
      JSON.stringify(realUrl) +
      ';\n'
  );
  return {
    root,
    toolsUrl: pathToFileURL(path.join(toolsDir, 'dist', 'index.js')).href,
  };
}

test('@knolo/tools fails fast on unicode-nfkc-v2 when @knolo/core is too old', async () => {
  const { root, toolsUrl } = await toolsWithOldCore();
  const fixture = await decomposedTextService();
  try {
    const script =
      'const tools = await import(' +
      JSON.stringify(toolsUrl) +
      ');\n' +
      'const config = ' +
      JSON.stringify(fixture.config) +
      ';\n' +
      'const out = { supports: tools.KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2 };\n' +
      // The default matcher still works against the older core.
      'const legacy = await tools.KnoloOpenClawService.create(config);\n' +
      'out.legacyHits = (await legacy.search({ query: "menu" }, { agentId: "helper" })).hits.length;\n' +
      'try { await tools.KnoloOpenClawService.create({ ...config, textMatcher: "unicode-nfkc-v2" }); out.created = true; }\n' +
      'catch (error) { out.error = error.message; }\n' +
      'console.log(JSON.stringify(out));\n';
    const output = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', script],
      {
        cwd: root,
        encoding: 'utf8',
      }
    );
    const out = JSON.parse(output.trim().split('\n').pop());
    assert.equal(out.supports, false);
    assert.equal(out.legacyHits, 1);
    assert.equal(out.created, undefined);
    assert.match(
      out.error,
      /requires an @knolo\/core release that exports KNOWLEDGE_TEXT_QUERY_MATCHERS_V1/
    );
    assert.match(out.error, /KNOWLEDGE_TEXT_QUERY_MATCHERS_V1/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test('multi-megabyte U+FDFA query is rejected before Unicode folding', async () => {
  const fixture = await decomposedTextService({
    textMatcher: 'unicode-nfkc-v2',
  });
  try {
    const huge = '\uFDFA'.repeat(4_000_000);
    const started = performance.now();
    await assert.rejects(
      () => fixture.service.search({ query: huge }, caller),
      (error) => {
        assert.equal(error?.code, 'QUERY_INVALID');
        assert.match(String(error?.message), /query exceeds \d+ UTF-8 bytes/);
        return true;
      }
    );
    assert.ok(
      performance.now() - started < 500,
      'oversize query must be rejected before folding'
    );
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

// normalize always throws, and the case mappings throw on any non-ASCII
// string, while fn runs. ASCII case mapping is the same on every host and is
// left alone (the policy check lower-cases ASCII kinds).
async function withHostUnicodeSabotaged(fn) {
  const names = [
    'normalize',
    'toLowerCase',
    'toUpperCase',
    'toLocaleLowerCase',
    'toLocaleUpperCase',
  ];
  const saved = Object.fromEntries(
    names.map((name) => [name, String.prototype[name]])
  );
  const nonAscii = /[^\u0000-\u007f]/u;
  const calls = [];
  String.prototype.normalize = function () {
    calls.push('normalize');
    throw new Error('host String.prototype.normalize was called');
  };
  for (const name of names.slice(1)) {
    String.prototype[name] = function () {
      if (nonAscii.test(String(this))) {
        calls.push(name);
        throw new Error('host String.prototype.' + name + ' was called');
      }
      return saved[name].call(this);
    };
  }
  try {
    return await fn();
  } finally {
    for (const name of names) String.prototype[name] = saved[name];
    assert.deepEqual(calls, [], 'host Unicode functions were called');
  }
}

test('unicode-nfkc-v2 search and verifyReceipt never call host normalize or toLowerCase', async () => {
  // U+A7DA LATIN CAPITAL LETTER LAMBDA (Unicode 16.0) folds to U+A7DB.
  const { root, auditDir, service } = await decomposedTextService(
    { textMatcher: 'unicode-nfkc-v2' },
    'The \uA7DBambda rule. Re\u0301sume\u0301.'
  );
  try {
    const ids = [];
    await withHostUnicodeSabotaged(async () => {
      for (const query of [
        '\uA7DAAMBDA',
        'R\u00C9SUM\u00C9',
        '"The \uA7DAAMBDA\u2028rule"',
      ]) {
        const result = await service.search({ query }, caller);
        assert.equal(result.hits.length, 1, query);
        assert.equal(result.receipts[0].match, 'all', query);
        await service.verifyReceipt(result.receipts[0].receiptId);
        ids.push(result.receipts[0].receiptId);
      }
    });
    const receipt = await stored(auditDir, ids[0]);
    assert.equal(receipt.query, '\uA7DBambda');
    assert.deepEqual(receipt.queryResult.plan.textQuery.terms, [
      { text: '\uA7DBambda', phrase: false },
    ]);
    const phrase = await stored(auditDir, ids[2]);
    assert.deepEqual(phrase.queryResult.plan.textQuery.terms, [
      { text: 'the \uA7DBambda rule', phrase: true },
    ]);
    // The same receipts verify with the host functions restored.
    for (const id of ids) await service.verifyReceipt(id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('unicode-nfkc-v2 drops a query word that folds to nothing', async () => {
  const { root, auditDir, service } = await decomposedTextService({
    textMatcher: 'unicode-nfkc-v2',
  });
  try {
    // Three soft hyphens pass the 3 character minimum before folding and
    // fold to the empty string.
    await assert.rejects(
      service.search({ query: '\u00AD\u00AD\u00AD' }, caller),
      /query must not be empty/
    );
    const result = await service.search(
      { query: 'menu \u00AD\u00AD\u00AD' },
      caller
    );
    assert.equal(result.hits.length, 1);
    const receipt = await stored(auditDir, result.receipts[0].receiptId);
    assert.deepEqual(receipt.queryResult.plan.textQuery.terms, [
      { text: 'menu', phrase: false },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
