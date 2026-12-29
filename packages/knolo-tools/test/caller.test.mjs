import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

test('query receipt replay accepts absent and explicitly undefined caller IDs', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-caller-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal: 'reader', kind: 'chunk' },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('billing'), meta: {} },
    ],
  });
  const file = path.join(dir, 'billing.v5');
  const policyPath = path.join(dir, 'policy.json');
  const auditDir = path.join(dir, 'audit');
  await writeFile(file, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'billing',
        path: file,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['host'],
        principal: 'reader',
      },
    ],
  });

  for (const [optional, expected] of [
    [{}, {}],
    [{ sessionId: undefined, runId: undefined }, {}],
    [{ sessionId: undefined, runId: 'run' }, { runId: 'run' }],
    [{ sessionId: 'session', runId: undefined }, { sessionId: 'session' }],
    [
      { sessionId: 's', runId: 'r' },
      { sessionId: 's', runId: 'r' },
    ],
  ]) {
    const caller = Object.freeze({ agentId: 'host', ...optional });
    const { hits, receipts } = await service.search(
      { query: 'billing' },
      caller
    );
    assert.equal(hits.length, 1);
    assert.equal(receipts.length, 1);
    const { receiptId } = receipts[0];
    const record = JSON.parse(
      await readFile(path.join(auditDir, receiptId + '.json'), 'utf8')
    );
    assert.deepEqual(record.caller, { agentId: 'host', ...expected });
    await service.verifyReceipt(receiptId);
  }
});
