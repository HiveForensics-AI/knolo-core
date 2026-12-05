import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

// Builds the open-license example pack from the texts in ./sources.
// Every source file is one chunk. The build is deterministic: the same
// sources produce the same image bytes, sha256, and stateRoot.
//
// Usage: node build.mjs [out-dir]   (default ./pack-out)

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcesDir = path.join(here, 'sources');
const outDir = path.resolve(process.argv[2] ?? path.join(here, 'pack-out'));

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
    {
      effect: 'allow',
      action: 'read',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
  ],
};

const names = (await readdir(sourcesDir))
  .filter((name) => name.endsWith('.md'))
  .sort();
if (names.length === 0) throw new Error('no sources found');
const encoder = new TextEncoder();
const objects = [];
for (const name of names) {
  const text = await readFile(path.join(sourcesDir, name), 'utf8');
  objects.push({
    kind: 'chunk',
    bytes: encoder.encode(text),
    meta: { namespace: 'map-reading', source: name },
  });
}

const image = createKnowledgeImageV5({ policy, objects });
const sha256 = createHash('sha256').update(image.bytes).digest('hex');

await mkdir(outDir, { recursive: true });
const imagePath = path.join(outDir, 'pack.v5');
const policyPath = path.join(outDir, 'policy.json');
const auditDir = path.join(outDir, 'audit');
const configPath = path.join(outDir, 'knolo-mcp.json');
await mkdir(auditDir, { recursive: true });
await writeFile(imagePath, image.bytes);
await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
const config = {
  agentId: 'mcp',
  auditDir,
  mounts: [
    {
      id: 'open-license-pack',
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

process.stdout.write(
  `${JSON.stringify(
    { sha256, stateRoot: image.stateRoot, image: imagePath, config: configPath },
    null,
    2
  )}\n`
);
