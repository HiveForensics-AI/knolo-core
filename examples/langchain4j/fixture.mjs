import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const root = process.argv[2];
if (!root || !path.isAbsolute(root))
  throw new Error('Pass a temporary directory');
await mkdir(root, { recursive: true });
const principal = 'timetable:reader';
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal,
    kind: 'chunk',
  })),
};
const policyPath = path.join(root, 'policy.json');
await writeFile(policyPath, JSON.stringify(policy), { flag: 'wx' });

const mounts = [];
for (const [id, text] of [
  ['winter', 'Harbor shuttle 港口接驳车 departs at 07:42 from gate B.'],
  ['summer', 'Harbor shuttle 港口接驳车 departs at 18:37 from gate D.'],
]) {
  const image = createKnowledgeImageV5({
    actor: 'timetable',
    policy,
    objects: [
      { kind: 'chunk', bytes: Buffer.from(text), meta: { season: id } },
    ],
  });
  const file = path.join(root, id + '.v5');
  await writeFile(file, image.bytes, { flag: 'wx' });
  mounts.push({
    id,
    path: file,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    agents: ['timetable'],
    principal,
    policyPath,
  });
}
const config = path.join(root, 'knolo-mcp.json');
await writeFile(
  config,
  JSON.stringify({
    agentId: 'timetable',
    auditDir: path.join(root, 'audit'),
    mounts,
  }),
  { flag: 'wx' }
);
console.log(
  JSON.stringify({
    config,
    server: fileURLToPath(
      new URL('../bin/knolo-mcp.mjs', import.meta.resolve('@knolo/mcp'))
    ),
    cli: fileURLToPath(
      new URL('./bin/knolo.mjs', import.meta.resolve('@knolo/cli/package.json'))
    ),
    roots: Object.fromEntries(mounts.map((m) => [m.id, m.stateRoot])),
  })
);
