import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const destination = path.resolve(process.argv[2]);
await mkdir(destination, { recursive: true });
const text = new TextEncoder();
const allowed = [
  {
    effect: 'allow',
    action: 'query',
    principal: 'dotnet:reader',
    kind: 'chunk',
  },
  {
    effect: 'allow',
    action: 'read',
    principal: 'dotnet:reader',
    kind: 'chunk',
  },
];
for (const scenario of ['allow', 'deny', 'audit-blocked', 'bad-pin']) {
  const root = path.join(destination, scenario);
  await mkdir(root);
  const policy = {
    version: 1,
    default: 'deny',
    rules: scenario === 'deny' ? [] : allowed,
  };
  const image = createKnowledgeImageV5({
    actor: 'dotnet-example',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: text.encode(
          'Operations restart approval requires an approved change ticket and an assigned incident owner.'
        ),
        meta: { namespace: 'operations', source: 'synthetic-runbook.md' },
      },
      {
        kind: 'chunk',
        bytes: text.encode(
          'Operations retention backups must have a recorded restore-test date.'
        ),
        meta: { namespace: 'operations', source: 'synthetic-retention.md' },
      },
      {
        kind: 'metadata',
        bytes: text.encode(
          'Operations PRIVATE_CONTEXT_MUST_NOT_REACH_MODEL: synthetic non-chunk record denied by policy.'
        ),
        meta: { source: 'synthetic-private.md' },
      },
    ],
  });
  await writeFile(path.join(root, 'operations.v5'), image.bytes);
  await writeFile(
    path.join(root, 'policy.json'),
    JSON.stringify(policy, null, 2) + '\n'
  );
  let auditDir = path.join(root, 'audit');
  if (scenario === 'audit-blocked') {
    const blocker = path.join(root, 'not-a-directory');
    await writeFile(blocker, 'Synthetic audit-storage failure.');
    auditDir = path.join(blocker, 'audit');
  }
  const config = {
    agentId: 'dotnet',
    auditDir,
    mounts: [
      {
        id: 'operations',
        path: path.join(root, 'operations.v5'),
        sha256:
          scenario === 'bad-pin'
            ? '0'.repeat(64)
            : createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath: path.join(root, 'policy.json'),
        agents: ['dotnet'],
        principal: 'dotnet:reader',
      },
    ],
  };
  await writeFile(
    path.join(root, 'knolo-mcp.json'),
    JSON.stringify(config, null, 2) + '\n'
  );
}
console.log(
  JSON.stringify({
    root: destination,
    scenarios: ['allow', 'deny', 'audit-blocked', 'bad-pin'],
  })
);
