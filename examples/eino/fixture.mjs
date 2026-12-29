import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const directory = path.resolve(process.argv[2]);
const principal = 'mcp:reader';
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow', action, principal, kind: 'chunk',
  })),
};

const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  policy,
  objects: [
    // The first 16-byte window would split the four-byte truck.
    'Return window 🚚 收货后 14 天内。',
    'Repairs are available for 90 days.',
  ].map((text) => ({
    kind: 'chunk',
    bytes: encoder.encode(text),
    meta: { namespace: 'support' },
  })),
});

const imagePath = path.join(directory, 'support.v5');
const policyPath = path.join(directory, 'policy.json');
const auditDir = path.join(directory, 'audit');
await mkdir(directory, { recursive: true });
await writeFile(imagePath, image.bytes);
await writeFile(policyPath, JSON.stringify(policy));
const config = {
  agentId: 'mcp',
  auditDir,
  maxExcerptBytes: 16,
  mounts: [{
    id: 'support-policy',
    path: imagePath,
    policyPath,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    agents: ['mcp'],
    principal,
  }],
};
await writeFile(path.join(directory, 'knolo-mcp.json'), JSON.stringify(config));
