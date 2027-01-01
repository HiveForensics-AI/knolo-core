import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'knolo handoff '));
const bin = join(dir, process.platform === 'win32' ? 'handoff.exe' : 'handoff');
const configPath = join(dir, 'knolo-mcp.json');
const policyPath = join(cwd, '../glama/policy.json');
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
const prefix = 'Dispatch PX7: ';

function mount(line) {
  const bytes = Buffer.from(`${line}\nNext shift: wait for the scan.\n`);
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes, meta: {} }],
  });
  const path = join(dir, 'dispatch.v5');
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  const config = {
    agentId: 'dispatch',
    auditDir: join(dir, 'audit'),
    maxExcerptBytes: 16,
    mounts: [
      {
        id: 'desk',
        path,
        sha256,
        stateRoot: image.stateRoot,
        policyPath,
        principal: 'mcp:reader',
        agents: ['dispatch'],
      },
    ],
  };
  writeFileSync(path, image.bytes);
  writeFileSync(configPath, JSON.stringify(config));
  return config;
}

async function search(config) {
  const json = execFileSync(bin, [configPath, 'search'], {
    cwd,
    encoding: 'utf8',
  });
  const { receiptId, ...ref } = JSON.parse(json);
  assert.match(receiptId, /^qr_[a-f0-9]+$/u);
  const service = await KnoloOpenClawService.create(config);
  await service.verifyReceipt(receiptId);
  const record = JSON.parse(
    readFileSync(join(config.auditDir, receiptId + '.json'), 'utf8')
  );
  assert.deepEqual(ref, {
    imageId: record.imageId,
    objectId: record.returned[0].objectId,
    stateRoot: record.stateRoot,
  });
  // The 16-byte limit falls inside the four-byte parcel symbol.
  assert.deepEqual(record.returned, [
    { objectId: ref.objectId, start: 0, end: Buffer.byteLength(prefix) },
  ]);
  return JSON.stringify(ref);
}

try {
  execFileSync('go', ['build', '-mod=readonly', '-o', bin, '.'], {
    cwd,
    stdio: 'inherit',
  });
  const original = prefix + '📦 交接在东门。Use the east gate.';
  const updated = prefix + '📦 交接在西门。Use the west gate.';
  const ref = await search(mount(original));
  const read = (input) =>
    execFileSync(bin, [configPath, 'get'], { cwd, input, encoding: 'utf8' });
  assert.equal(read(ref), original + '\n');

  const next = mount(updated);
  const stale = spawnSync(bin, [configPath, 'get'], {
    cwd,
    input: ref,
    encoding: 'utf8',
  });
  assert.equal(stale.status, 1, stale.stderr);
  assert.match(stale.stderr, /STATE_ROOT_MISMATCH/u);
  assert.equal(stale.stdout, '');
  assert.equal(read(await search(next)), updated + '\n');
  console.log(
    'Verified both search receipts. Read east, refused the old reference, then read west.'
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
