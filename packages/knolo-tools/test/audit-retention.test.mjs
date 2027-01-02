import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

const caller = { agentId: 'mcp' };
const name = (i) =>
  `${i % 2 ? 'er' : 'qr'}_${i.toString(16).padStart(24, '0')}.json`;

async function fixture(t, maxAuditRecords) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'knolo-retention-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      effect: 'allow',
      action,
      principal: 'box:reader',
      kind: 'chunk',
    })),
  };
  const image = createKnowledgeImageV5({
    actor: 'retention-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note'),
        meta: { path: 'billing.md' },
      },
    ],
  });
  const mount = {
    id: 'skills',
    path: path.join(root, 'skills.v5'),
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath: path.join(root, 'policy.json'),
    agents: ['mcp'],
    principal: 'box:reader',
  };
  await fs.writeFile(mount.path, image.bytes);
  await fs.writeFile(mount.policyPath, JSON.stringify(policy));
  await fs.mkdir(auditDir);
  const config = { auditDir, mounts: [mount], maxAuditRecords };
  const service = await KnoloOpenClawService.create(config);
  const write = () =>
    service.writeEvidenceReceipt({
      imageId: mount.id,
      byteSha256: mount.sha256,
      stateRoot: mount.stateRoot,
      caller,
      tool: 'knolo_kar_verify',
      graphSha256: null,
      outcome: { ok: true },
    });
  return { auditDir, config, service, write };
}

test('audit checks bound work in flight, drain on failure and retry the whole directory', async (t) => {
  const { auditDir, service, write } = await fixture(t, 130);
  const files = Array.from({ length: 130 }, (_, i) => name(i));
  for (const file of files) await fs.writeFile(path.join(auditDir, file), '{}');
  const original = fs.stat;
  let active = 0;
  let peak = 0;
  let calls = 0;
  let injectFailure = true;
  fs.stat = async (target, ...args) => {
    if (path.dirname(target) !== auditDir) return original(target, ...args);
    peak = Math.max(peak, ++active);
    try {
      calls++;
      if (injectFailure && calls === 70)
        throw new Error('synthetic stat failure');
      await setImmediate();
      return await original(target, ...args);
    } finally {
      active--;
    }
  };
  syncBuiltinESMExports();
  try {
    await assert.rejects(write, { code: 'AUDIT_UNAVAILABLE' });
    assert.equal(active, 0);
    assert.deepEqual((await fs.readdir(auditDir)).sort(), files.sort());
    injectFailure = false;
    calls = 0;
    const found = await service.search({ query: 'billing' }, caller);
    assert.equal(found.hits.length, 1);
    assert.equal(calls, files.length);
    assert.ok(peak > 1 && peak <= 64, `peak stat calls: ${peak}`);
    assert.equal((await fs.readdir(auditDir)).length, files.length);
  } finally {
    fs.stat = original;
    syncBuiltinESMExports();
  }
});

test('byte retention orders both receipt kinds across batches by time then name', async (t) => {
  const { auditDir, service, config, write } = await fixture(t, 1000);
  const first = await write();
  const file = path.join(auditDir, first.receiptId + '.json');
  const { size } = await fs.stat(file);
  await fs.unlink(file);
  await service.reload({ ...config, maxAuditBytes: size + 4 });
  await fs.writeFile(path.join(auditDir, 'unrelated.json'), 'keep');
  await fs.mkdir(path.join(auditDir, name(500)));
  for (let i = 0; i < 135; i++) {
    const target = path.join(auditDir, name(i));
    await fs.writeFile(target, '{}');
    // The three newest tie; the lexically first of those must also go.
    const time = [0, 67, 134].includes(i) ? 2000 : 1000;
    await fs.utimes(target, time, time);
  }
  const saved = await write();
  assert.deepEqual(
    (await fs.readdir(auditDir)).sort(),
    [
      name(0),
      name(134),
      name(500),
      'unrelated.json',
      saved.receiptId + '.json',
    ].sort()
  );
});
