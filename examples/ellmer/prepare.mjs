// Two editions of a fictional service's reporting manual. No request logs go in the image.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const home = resolve(process.argv[2]);
const agentId = 'ellmer';
const principal = 'report:analyst';
const auditDir = join(home, 'audit');
const policyPath = join(home, 'policy.json');
const path = join(home, 'manual.v5');
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    action,
    kind: 'chunk',
    principal,
    effect: 'allow',
  })),
};

function edition(year, type) {
  const rule = { report: `latency${year}`, unit: 'ms', p: 0.9, type };
  return {
    kind: 'chunk',
    bytes: new TextEncoder().encode(JSON.stringify(rule)),
    meta: { namespace: 'methods' },
  };
}

const objects = [edition(2024, 1), edition(2025, 7)];
if (process.argv[3] === '--ambiguous') objects.push(edition(2025, 1));
const image = createKnowledgeImageV5({ policy, objects });
const mount = {
  id: 'manual',
  path,
  policyPath,
  principal,
  agents: [agentId],
  sha256: createHash('sha256').update(image.bytes).digest('hex'),
  stateRoot: image.stateRoot,
};

await mkdir(home);
await mkdir(auditDir);
await writeFile(path, image.bytes);
await writeFile(policyPath, JSON.stringify(policy));
await writeFile(
  join(home, 'knolo.json'),
  JSON.stringify({ agentId, auditDir, mounts: [mount] }, null, 2)
);
