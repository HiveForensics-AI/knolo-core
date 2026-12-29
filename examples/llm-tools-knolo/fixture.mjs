import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const root = await mkdtemp(
  path.join(path.resolve(process.argv[2] ?? tmpdir()), 'knolo llm ')
);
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
const policyPath = path.join(root, 'policy.json');
await writeFile(policyPath, JSON.stringify(policy));

async function mount(id, rule) {
  // The identical label has the same object ID in both images.
  const image = createKnowledgeImageV5({
    policy,
    objects: [rule, 'The violet label means café equipment.'].map((s) => ({
      kind: 'chunk',
      meta: { namespace: 'repair-shop' },
      bytes: new TextEncoder().encode(s),
    })),
  });
  const file = path.join(root, id + '.v5');
  await writeFile(file, image.bytes);
  return {
    id,
    path: file,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath,
    agents: ['mcp'],
    principal: 'mcp:reader',
  };
}

const config = {
  agentId: 'mcp',
  auditDir: path.join(root, 'audit'),
  mounts: [
    await mount(
      'counter',
      'The pickup cutoff at the counter is 18:00. Bring the blue slip.'
    ),
    await mount(
      'courier',
      'The courier pickup cutoff is 16:30 Reykjavík time. Book a van.'
    ),
  ],
};
await mkdir(config.auditDir);
const configPath = path.join(root, 'knolo-mcp.json');
await writeFile(configPath, JSON.stringify(config, null, 2) + '\n');
console.log(configPath);
