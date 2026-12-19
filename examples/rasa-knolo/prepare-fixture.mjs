import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

if (!process.argv[2]) throw new Error('Pass an output directory.');
const dir = path.resolve(process.argv[2]);
await mkdir(path.join(dir, 'audit'), { recursive: true });
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow', action, principal: 'mcp:reader', kind: 'chunk',
  })),
};
const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  policy,
  objects: [
    'Annual enterprise refunds are available within 30 days.',
    'Monthly plans are available within 14 days.',
  ].map((text) => ({
    kind: 'chunk', bytes: encoder.encode(text), meta: { namespace: 'support' },
  })),
});
const imagePath = path.join(dir, 'support.v5');
const policyPath = path.join(dir, 'policy.json');
await writeFile(imagePath, image.bytes);
await writeFile(policyPath, JSON.stringify(policy, null, 2));
const config = {
  agentId: 'mcp',
  auditDir: path.join(dir, 'audit'),
  mounts: [{
    id: 'support-policy', path: imagePath, policyPath,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot, agents: ['mcp'], principal: 'mcp:reader',
  }],
};
const configPath = path.join(dir, 'knolo-mcp.json');
await writeFile(configPath, JSON.stringify(config, null, 2));
process.stdout.write(configPath + '\n');
