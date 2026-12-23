import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

test('writeEvidenceReceipt rejects own __proto__, circular refs, sparse arrays, and -0 in outcome during canonicalization', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-tools-canon-'));
  try {
    const policy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          principal: 'reader',
          action: 'query',
          kind: 'chunk',
        },
        { effect: 'allow', principal: 'reader', action: 'read', kind: 'chunk' },
      ],
    };
    const policyPath = path.join(dir, 'policy.json');
    writeFileSync(policyPath, JSON.stringify(policy), 'utf8');
    const built = createKnowledgeImageV5({
      actor: 'test',
      sequence: 1,
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: Buffer.from('hello world'),
          meta: { source: 'a.txt' },
        },
      ],
    });
    const imgPath = path.join(dir, 'pack.v5');
    writeFileSync(imgPath, built.bytes);
    const sha256 = createHash('sha256').update(built.bytes).digest('hex');

    const service = await KnoloOpenClawService.create({
      auditDir: path.join(dir, 'audit'),
      mounts: [
        {
          id: 'm1',
          path: imgPath,
          sha256,
          stateRoot: built.stateRoot,
          policyPath,
          agents: ['agent-1'],
          principal: 'reader',
        },
      ],
    });

    const baseReceipt = {
      imageId: 'm1',
      byteSha256: sha256,
      stateRoot: built.stateRoot,
      caller: { agentId: 'agent-1' },
      tool: 'knolo_kar_evaluate',
      graphSha256: null,
    };

    const protoOutcome = JSON.parse(
      '{"status":"SATISFIED","__proto__":{"polluted":true}}'
    );
    await assert.rejects(
      () =>
        service.writeEvidenceReceipt({ ...baseReceipt, outcome: protoOutcome }),
      /own __proto__ key/
    );

    const cyclic = { status: 'SATISFIED' };
    cyclic.self = cyclic;
    await assert.rejects(
      () => service.writeEvidenceReceipt({ ...baseReceipt, outcome: cyclic }),
      /circular reference/
    );

    const sparse = ['a', , 'b'];
    await assert.rejects(
      () =>
        service.writeEvidenceReceipt({
          ...baseReceipt,
          outcome: { status: 'SATISFIED', items: sparse },
        }),
      /sparse arrays/
    );

    await assert.rejects(
      () =>
        service.writeEvidenceReceipt({
          ...baseReceipt,
          outcome: { status: 'SATISFIED', count: -0 },
        }),
      /non-canonical number/
    );

    // Valid outcome still succeeds cleanly
    const ok = await service.writeEvidenceReceipt({
      ...baseReceipt,
      outcome: { status: 'SATISFIED', ok: true },
    });
    assert.match(ok.receiptId, /^er_[0-9a-f]{24}$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
