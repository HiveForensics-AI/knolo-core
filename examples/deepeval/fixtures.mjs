// A release changes a neighbouring paragraph. The requested object survives.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const root = resolve(process.argv[2]);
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
const policyPath = join(root, 'policy.json');
await writeFile(policyPath, JSON.stringify(policy), { flag: 'wx' });
const chunk = (text) => ({
  kind: 'chunk',
  bytes: new TextEncoder().encode(text),
  meta: { namespace: 'export-manual' },
});

for (const [release, size] of [
  ['previous', 40],
  ['current', 80],
]) {
  const dir = join(root, release);
  const auditDir = join(dir, 'audit');
  await mkdir(auditDir, { recursive: true });
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      chunk('Export dates use the ISO calendar format.'),
      chunk('A preview contains at most ' + size + ' rows.'),
    ],
  });
  const path = join(dir, 'manual.v5');
  await writeFile(path, image.bytes, { flag: 'wx' });
  const config = {
    agentId: 'mcp',
    auditDir,
    mounts: [
      {
        id: 'manual',
        path,
        policyPath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(join(dir, 'knolo-mcp.json'), JSON.stringify(config), {
    flag: 'wx',
  });
}
