import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

const encoder = new TextEncoder();
const policy = { version: 1, default: 'allow' };
const caller = { agentId: 'mcp' };
const contract = {
  format: 'knolo-kite-contract-1',
  question: 'Can contractor A access production?',
  obligations: [
    { id: 'policy', kind: 'authority', term: 'security policy' },
    { id: 'exception', kind: 'qualification', term: 'contractor exception' },
  ],
};
const rules = {
  format: 'knolo-kite-rules-1',
  proposition: 'contractor access',
  support: ['exception'],
  oppose: ['policy'],
  require: [],
  conflicts: [{ left: 'exception', right: 'policy' }],
  completeness: [],
};

async function kiteService(t) {
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The security policy forbids contractor access.\n'
        ),
        meta: { source: 'policy.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The contractor exception allows restricted access.\n'
        ),
        meta: { source: 'exception.md' },
      },
    ],
  });
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-kite-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const imagePath = path.join(root, 'policy.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'policy',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'reader',
        kite: true,
      },
    ],
  });
  const evaluate = async (extra) => {
    const result = await service.evaluateKite(
      { mountId: 'policy', contract, rules, ...extra },
      caller
    );
    const receipt = JSON.parse(
      await readFile(path.join(auditDir, `${result.receiptId}.json`), 'utf8')
    );
    return { result, outcome: receipt.outcome };
  };
  return evaluate;
}

test('KITE receipts record BOUND_EXCEEDED however the bound was hit', async (t) => {
  const evaluate = await kiteService(t);

  // The variant search runs out: core returns the verdict.
  const variants = await evaluate({
    changes: {
      format: 'knolo-kite-changes-1',
      changes: [
        { id: 'drop-policy', kind: 'retract', obligationId: 'policy' },
        { id: 'drop-exception', kind: 'retract', obligationId: 'exception' },
      ],
    },
    bounds: { maxVariants: 1 },
  });
  assert.equal(variants.result.verdict, 'BOUND_EXCEEDED');

  // The bound is hit before the search starts: core throws, and the service
  // still returns BOUND_EXCEEDED. The receipt must name the same verdict.
  for (const bounds of [
    { maxRetrievals: 1 },
    { maxGraphNodes: 1 },
    { maxRetrievals: 65 },
  ]) {
    const early = await evaluate({ bounds });
    assert.equal(early.result.verdict, 'BOUND_EXCEEDED');
    assert.equal(early.result.certificate, null);
    assert.deepEqual(early.outcome, variants.outcome, JSON.stringify(bounds));
    assert.equal(early.outcome.status, early.result.verdict);
  }

  // Other KITE failures have no verdict and keep the plain failure outcome.
  const mismatch = await evaluate({ question: 'Another question?' });
  assert.equal(mismatch.result.verdict, null);
  assert.deepEqual(mismatch.outcome, {
    ok: false,
    code: 'KITE_CONTRACT_INVALID',
  });
});
