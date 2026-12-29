import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createKnowledgeImageV5 } from '@knolo/core';
import { createKnoloLangGraph } from './graph.mjs';

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'langgraph:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'langgraph:reader',
      kind: 'chunk',
    },
  ],
};

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

const workDir = await mkdtemp(path.join(os.tmpdir(), 'knolo-langgraph-demo-'));
try {
  const image = createKnowledgeImageV5({
    actor: 'langgraph-demo',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Annual enterprise refunds require finance director sign-off within 14 calendar days.'
        ),
        meta: { path: 'policies/refunds.md' },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Standard monthly plans self-cancel in the billing portal with no prorated refund.'
        ),
        meta: { path: 'policies/monthly.md' },
      },
    ],
  });

  const imagePath = path.join(workDir, 'refunds.knolo');
  const policyPath = path.join(workDir, 'policy.json');
  const auditDir = path.join(workDir, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy, null, 2));

  const app = await createKnoloLangGraph({
    imageId: 'refund-policies',
    imagePath,
    expectedSha256: sha256Hex(image.bytes),
    expectedStateRoot: image.stateRoot,
    policyPath,
    auditDir,
    packReference: 'example/refund-policies@1.0.0',
  });

  const result = await app.invoke({
    query: 'enterprise refunds',
    caller: { agentId: 'langgraph-agent', runId: 'demo-run-1' },
  });

  console.log(
    JSON.stringify(
      {
        modelCalled: false,
        status: result.status,
        receiptId: result.receiptId,
        verifiedAnswer: result.verifiedAnswer,
        hitCount: result.documents.length,
        answer: result.answer,
      },
      null,
      2
    )
  );
} finally {
  await rm(workDir, { recursive: true, force: true });
}
