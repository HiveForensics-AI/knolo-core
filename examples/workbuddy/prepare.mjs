// Build both projects from synthetic data. Never read or merge a user's settings.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const destination = process.argv[2];
if (
  process.argv.length !== 3 ||
  !destination?.trim() ||
  destination.startsWith('-')
) {
  console.error('Usage: node examples/workbuddy/prepare.mjs <new-directory>');
  process.exit(2);
}
const server = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
if (!existsSync(new URL('../../packages/mcp/dist/cli.js', import.meta.url))) {
  throw new Error('Build @knolo/mcp before preparing the WorkBuddy projects.');
}

const root = resolve(destination);
mkdirSync(root, { mode: 0o700 }); // Deliberately non-recursive. Refuse any existing destination.
const save = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const principal = 'workbuddy:desk';
const policy = {
  version: 1,
  default: 'deny',
  rules: ['read', 'query'].map((action) => ({
    effect: 'allow',
    action,
    principal,
    kind: 'chunk',
  })),
};
const policyPath = join(root, 'policy.json');
save(policyPath, policy);

for (const [id, project, cutoff] of [
  ['east', 'East 东仓', '16:00'],
  ['west', 'West 西仓', '16:30'],
]) {
  const desk = join(root, project);
  const configDir = join(desk, '.workbuddy');
  const data = join(root, id);
  const auditDir = join(data, 'receipts');
  for (const path of [desk, configDir, data, auditDir]) mkdirSync(path);
  const rows = [
    ['PICKUP42', cutoff],
    ['PICKUP420', '19:00'],
    ['PICKUP88', '15:00'],
    ['PICKUP88', '18:00'],
  ];
  const image = createKnowledgeImageV5({
    policy,
    objects: rows.map(([code, time], index) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(
        `${code} · ${project} · 当日提货截止 ${time}（含），超过截止时间请次日提货。`
      ),
      meta: { namespace: 'pickup', source: `${id}-${index + 1}.txt` },
    })),
  });
  const path = join(data, 'pickup.v5');
  writeFileSync(path, image.bytes, { flag: 'wx' });
  const config = join(data, 'knolo.json');
  save(config, {
    agentId: 'workbuddy',
    auditDir,
    mounts: [
      {
        id,
        path,
        policyPath,
        principal,
        agents: ['workbuddy'],
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
      },
    ],
  });
  save(join(configDir, 'mcp.json'), {
    mcpServers: {
      knolo_pickup: {
        command: process.execPath,
        args: [server, '--config', config],
      },
    },
  });
  console.log(desk);
}
