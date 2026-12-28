import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';

const dir = mkdtempSync(join(tmpdir(), 'psaisuite desk '));
try {
  const policy = {
    version: 1, default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'desk', kind: 'chunk' }],
  };
  const text = 'Café ☕ — use the blue return chute.';
  const image = createKnowledgeImageV5({
    actor: 'desk', policy,
    objects: [text, 'Unrelated shelf labels.', '2026-12-27T02:03:04.123+00:00'].map((line, i) => ({
      kind: 'chunk', bytes: Buffer.from(line), meta: { path: ['desk.md', 'labels.md', 'closing.md'][i] },
    })),
  });
  const mount = {
    id: 'desk', path: join(dir, 'desk.v5'), policyPath: join(dir, 'policy.json'),
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot, agents: ['psaisuite'], principal: 'desk',
  };
  const config = { auditDir: join(dir, 'audit'), mounts: [mount] };
  writeFileSync(mount.path, image.bytes);
  writeFileSync(mount.policyPath, JSON.stringify(policy));
  // Also accept a UTF-8 BOM from Windows PowerShell.
  writeFileSync(join(dir, 'config.json'), '\uFEFF' + JSON.stringify(config));
  writeFileSync(join(dir, 'wrong-pin.json'), JSON.stringify({
    ...config, mounts: [{ ...mount, sha256: '0'.repeat(64) }],
  }));

  const blocked = join(dir, 'occupied');
  writeFileSync(blocked, 'An existing file cannot be the audit directory.');
  writeFileSync(join(dir, 'no-audit.json'), JSON.stringify({ ...config, auditDir: blocked }));

  const script = fileURLToPath(new URL('smoke.ps1', import.meta.url));
  const output = execFileSync('pwsh', [
    '-NoProfile', '-NonInteractive', '-File', script, '-Fixture', dir,
  ], { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'inherit'] });
  const hit = JSON.parse(output);
  assert.equal(hit.excerpt, text);
  assert.equal(hit.start, 0);
  assert.equal(hit.end, Buffer.byteLength(text));
  assert.equal(hit.imageId, mount.id);
  assert.equal(hit.stateRoot, image.stateRoot);
  const read = name => JSON.parse(readFileSync(join(config.auditDir, name), 'utf8'));
  const records = readdirSync(config.auditDir).filter(f => f.endsWith('.json')).map(read);
  const approved = records.find(r => r.receiptId === hit.receiptId);
  assert.equal(approved.caller.agentId, 'psaisuite');
  assert.equal(approved.query, 'café chute');
  assert.equal(approved.returned[0].objectId, hit.objectId);
  const service = await KnoloOpenClawService.create(config);
  for (const record of records) await service.verifyReceipt(record.receiptId);
  assert.equal(records.length, 6);
  console.log('PSAISuite OK: two turns, one reviewed excerpt, six local receipts replayed.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
