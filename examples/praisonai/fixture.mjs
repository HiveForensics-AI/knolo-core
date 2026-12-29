// Local, synthetic integration fixture adapted from the Knolo MCP README.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const dir = resolve('fixture');
mkdirSync(dir, { recursive: true });
const policy = { version: 1, default: 'deny', rules: [
  { effect: 'allow', action: 'query', principal: 'mcp:reader', kind: 'chunk' },
  { effect: 'allow', action: 'read', principal: 'mcp:reader', kind: 'chunk' },
] };
const image = createKnowledgeImageV5({ policy, objects: [{
  kind: 'chunk',
  bytes: new TextEncoder().encode('Annual enterprise refunds are available within 30 days.'),
  meta: { namespace: 'support' },
}] });
const imagePath = resolve(dir, 'handbook.knolo');
const policyPath = resolve(dir, 'handbook.policy.json');
writeFileSync(imagePath, image.bytes);
writeFileSync(policyPath, JSON.stringify(policy, null, 2));
const config = {
  agentId: 'mcp', auditDir: resolve(dir, 'audit'),
  mounts: [{ id: 'handbook', path: imagePath,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot, policyPath, agents: ['mcp'], principal: 'mcp:reader' }],
};
writeFileSync(resolve(dir, 'knolo-mcp.json'), JSON.stringify(config, null, 2));
console.log(`Fixture and config written to ${dir}`);
