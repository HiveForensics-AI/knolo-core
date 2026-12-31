import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
} from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';

const encoder = new TextEncoder();
const principal = 'openclaw:support-agent';
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    { effect: 'allow', action: 'query', principal, kind: 'chunk' },
    { effect: 'allow', action: 'read', principal, kind: 'chunk' },
  ],
};
const caller = { agentId: 'support-agent', sessionId: 'session-1' };

async function fixture() {
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: {},
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Payroll exports are restricted to finance admins.'
        ),
        meta: {},
      },
    ],
  });
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-tools-query-binding-')
  );
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['support-agent'],
        principal,
      },
    ],
    auditDir: path.join(root, 'audit'),
  });
  return { root, service };
}

function redigest(receipt) {
  const { recordDigest: _recordDigest, ...body } = receipt;
  return {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
}

async function searchAndRead(root, service, query) {
  const result = await service.search({ query }, caller);
  const receiptId = result.receipts[0].receiptId;
  const receiptPath = path.join(root, 'audit', `${receiptId}.json`);
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
  return { receiptId, receiptPath, receipt };
}

function isQueryMismatch(error) {
  return (
    error instanceof KnoloPluginError &&
    error.code === 'IMAGE_INVALID' &&
    /query text does not match its plan/.test(error.message)
  );
}

test('verifyReceipt rejects substring-only query text forgery on zero-hit whole-word plans', async () => {
  const { root, service } = await fixture();
  try {
    // "fund" is not a whole word in the image, so the search legitimately returns 0 hits.
    const { receiptId, receiptPath, receipt } = await searchAndRead(
      root,
      service,
      'fund'
    );
    assert.equal(receipt.hitCount, 0);
    assert.equal(receipt.match, 'none');

    // Rewriting query to "enterprise refunds" contains "fund" as a substring of
    // "refunds", but its parsed whole-word tokens ["enterprise", "refunds"] do not
    // include the searched token "fund".
    await writeFile(
      receiptPath,
      JSON.stringify(redigest({ ...receipt, query: 'enterprise refunds' }))
    );
    await assert.rejects(service.verifyReceipt(receiptId), isQueryMismatch);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyReceipt rejects non-empty search terms forged onto an empty-term plan', async () => {
  const { root, service } = await fixture();
  try {
    // Stopwords drop every term, yielding plan.textQuery.terms = [] and 0 hits.
    const { receiptId, receiptPath, receipt } = await searchAndRead(
      root,
      service,
      'the of'
    );
    assert.deepEqual(receipt.queryResult.plan.textQuery.terms, []);
    assert.equal(receipt.hitCount, 0);

    for (const forgedQuery of ['enterprise refunds', '"a"', 'payroll']) {
      await writeFile(
        receiptPath,
        JSON.stringify(redigest({ ...receipt, query: forgedQuery }))
      );
      await assert.rejects(
        service.verifyReceipt(receiptId),
        isQueryMismatch,
        `expected forged query ${forgedQuery} to fail`
      );
    }

    // Another stopword/short-word query that also drops every term remains valid.
    await writeFile(
      receiptPath,
      JSON.stringify(redigest({ ...receipt, query: 'is to and ?' }))
    );
    await service.verifyReceipt(receiptId);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyReceipt enforces quoted phrase, mode, and syntax consistency while allowing NFKC and punctuation variants', async () => {
  const { root, service } = await fixture();
  try {
    const phrased = await searchAndRead(
      root,
      service,
      '"annual enterprise" refunds'
    );
    // Unquoting a multi-word phrase changes phrase=true into separate unquoted words.
    await writeFile(
      phrased.receiptPath,
      JSON.stringify(
        redigest({ ...phrased.receipt, query: 'annual enterprise refunds' })
      )
    );
    await assert.rejects(
      service.verifyReceipt(phrased.receiptId),
      isQueryMismatch
    );

    // Malformed quote syntax and NFKC-blank strings cannot originate from search().
    for (const malformed of [
      '"annual enterprise" "unclosed',
      '"bad \\n escape" refunds',
      '\u3000',
    ]) {
      await writeFile(
        phrased.receiptPath,
        JSON.stringify(redigest({ ...phrased.receipt, query: malformed }))
      );
      await assert.rejects(
        service.verifyReceipt(phrased.receiptId),
        isQueryMismatch
      );
    }

    // NFKC fullwidth compatibility characters and sentence punctuation still verify.
    await writeFile(
      phrased.receiptPath,
      JSON.stringify(
        redigest({
          ...phrased.receipt,
          query: '"Annual Enterprise" (Ｅｎｔｅｒｐｒｉｓｅ) refunds?',
        })
      )
    );
    await service.verifyReceipt(phrased.receiptId);

    // Mode consistency: an OR ("any") plan cannot omit OR, and a "partial" plan cannot add OR.
    const anySearch = await searchAndRead(root, service, 'enterprise OR zebra');
    assert.equal(anySearch.receipt.queryResult.plan.textQuery.mode, 'any');
    await writeFile(
      anySearch.receiptPath,
      JSON.stringify(
        redigest({ ...anySearch.receipt, query: 'enterprise zebra' })
      )
    );
    await assert.rejects(
      service.verifyReceipt(anySearch.receiptId),
      isQueryMismatch
    );

    const partialSearch = await searchAndRead(
      root,
      service,
      'enterprise zebra'
    );
    assert.equal(
      partialSearch.receipt.queryResult.plan.textQuery.mode,
      'partial'
    );
    await writeFile(
      partialSearch.receiptPath,
      JSON.stringify(
        redigest({ ...partialSearch.receipt, query: 'enterprise OR zebra' })
      )
    );
    await assert.rejects(
      service.verifyReceipt(partialSearch.receiptId),
      isQueryMismatch
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
