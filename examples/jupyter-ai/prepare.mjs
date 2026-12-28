// Build two fresh Jupyter AI workspaces. Never edit an existing settings file.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

if (process.argv.length !== 3) {
  throw new Error('Usage: node prepare.mjs <new-directory>');
}
const root = path.resolve(process.argv[2]);
await mkdir(root);
const server = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
const principal = 'mcp:reader';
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

for (const [project, unit] of [
  ['weather', 'station'],
  ['astronomy', 'telescope'],
]) {
  const dir = path.join(root, project);
  const settings = path.join(dir, '.jupyter');
  const auditDir = path.join(dir, 'audit');
  await mkdir(dir);
  await mkdir(settings);
  await mkdir(auditDir);
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Validation split: hold out every observation from the same ' +
            unit +
            ' together.'
        ),
        meta: { namespace: 'methods' },
      },
    ],
  });
  const imagePath = path.join(dir, 'methods.v5');
  const policyPath = path.join(dir, 'policy.json');
  const config = path.join(dir, 'knolo-mcp.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(
    config,
    JSON.stringify(
      {
        agentId: 'mcp',
        auditDir,
        mounts: [
          {
            id: 'methods',
            path: imagePath,
            sha256: createHash('sha256').update(image.bytes).digest('hex'),
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['mcp'],
            principal,
          },
        ],
      },
      null,
      2
    )
  );
  const client = {
    mcp_servers: [
      {
        name: 'knolo',
        command: process.execPath,
        args: [server, '--config', config],
        env: [],
      },
    ],
  };
  // PersonaManager reads with the platform's default text encoding.
  const ascii = JSON.stringify(client, null, 2).replace(
    /[^\x00-\x7f]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
  );
  await writeFile(path.join(settings, 'mcp_settings.json'), ascii + '\n');
}
