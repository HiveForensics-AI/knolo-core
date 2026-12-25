import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dest = process.argv[2];
if (!dest) throw new Error('usage: build.mjs <outdir>');
await mkdir(dest, { recursive: true });

const enc = new TextEncoder();
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'mcp:reader', kind: 'chunk' },
  ],
};

const sources = [
  'arkui-state-management.md',
  'stage-model-ability-lifecycle.md',
  'permissions-and-privacy.md',
  'signing-and-store-release.md',
  'responsive-layout-breakpoints.md',
];
const objects = [];
for (const name of sources) {
  const text = await readFile(path.join(here, 'sources', name), 'utf8');
  objects.push({
    kind: 'chunk',
    bytes: enc.encode(text),
    meta: { path: `harmonyos-app-development/${name}`, license: 'Apache-2.0' },
  });
}

const image = createKnowledgeImageV5({
  actor: 'pack-builder',
  policy,
  objects,
});
const imagePath = path.join(dest, 'harmonyos-app-development.v5');
const policyPath = path.join(dest, 'policy.json');
const auditDir = path.join(dest, 'audit');
const configPath = path.join(dest, 'knolo-mcp.json');
await writeFile(imagePath, image.bytes);
await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
await mkdir(auditDir, { recursive: true });
const sha256 = createHash('sha256').update(image.bytes).digest('hex');
const config = {
  agentId: 'mcp',
  auditDir,
  mounts: [
    {
      id: 'harmonyos-app-development',
      path: imagePath,
      sha256,
      stateRoot: image.stateRoot,
      policyPath,
      agents: ['mcp'],
      principal: 'mcp:reader',
    },
  ],
};
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
console.log(
  JSON.stringify({
    config: configPath,
    image: imagePath,
    sha256,
    stateRoot: image.stateRoot,
  })
);
