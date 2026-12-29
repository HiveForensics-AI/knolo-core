import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const root = await mkdtemp(path.join(tmpdir(), 'knolo-blender-'));
const config = path.join(root, 'mount.json');
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal: 'mcp:reader',
    kind: 'chunk',
  })),
};
const bytes = Buffer.from('renderdelivery 1920x1080 square END');
const image = createKnowledgeImageV5({
  policy,
  objects: [{ kind: 'chunk', bytes, meta: {} }],
});
const mount = {
  id: 'delivery',
  path: path.join(root, 'delivery.v5'),
  agents: ['mcp'],
  principal: 'mcp:reader',
  policyPath: path.join(root, 'policy.json'),
  stateRoot: image.stateRoot,
  sha256: createHash('sha256').update(image.bytes).digest('hex'),
};
const auditDir = path.join(root, 'audit');
async function run(script, options = {}, prefix = '') {
  await writeFile(
    config,
    prefix +
      JSON.stringify({ agentId: 'mcp', auditDir, mounts: [mount], ...options })
  );
  const output = execFileSync(
    process.env.KNOLO_BLENDER || 'blender',
    [
      '--background',
      '--factory-startup',
      '--disable-autoexec',
      '--python-exit-code',
      '1',
      '--python',
      fileURLToPath(new URL(script, import.meta.url)),
    ],
    {
      encoding: 'utf8',
      timeout: 90000,
      env: {
        ...process.env,
        KNOLO_NODE: process.execPath,
        KNOLO_MCP_CONFIG: config,
      },
    }
  );
  const result = output.match(/^KNOLO_RESULT (.+)$/m);
  assert.ok(result, output);
  return JSON.parse(result[1]);
}
try {
  await writeFile(mount.path, image.bytes);
  await writeFile(mount.policyPath, JSON.stringify(policy));
  const { source } = await run('smoke.py');
  assert.equal(source.stateRoot, image.stateRoot);
  assert.equal(source.sha256, mount.sha256);
  const receipt = JSON.parse(
    await readFile(path.join(auditDir, source.receiptId + '.json'), 'utf8')
  );
  assert.deepEqual(receipt.returned, [
    { objectId: source.objectId, start: 0, end: bytes.length },
  ]);
  assert.equal(
    (await run('preflight.py', { maxExcerptBytes: 16 })).status,
    'NEED_CONTEXT'
  );
  assert.equal(
    (await run('preflight.py', { maxExcerptBytes: bytes.length })).status,
    'NEED_CONTEXT'
  );
  assert.equal(
    (await run('preflight.py', { maxHits: 1 })).status,
    'NEED_CONTEXT'
  );
  assert.equal((await run('smoke.py', { maxHits: 2 })).status, 'MATCH');
  // Windows editors may write a UTF-8 byte order mark.
  assert.equal((await run('smoke.py', {}, '\uFEFF')).status, 'MATCH');
  mount.sha256 = '0'.repeat(64);
  assert.equal((await run('preflight.py')).status, 'NEED_CONTEXT');
  console.log(
    'PASS: scale, match, aspect, crop, receipt range, clipped rule, bad pin'
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
