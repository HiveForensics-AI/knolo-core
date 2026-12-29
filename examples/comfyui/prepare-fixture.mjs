import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const root = await mkdtemp(join(tmpdir(), 'knolo style '));
const principal = 'studio:artist';
const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
};
const styles = [
  'Paper lantern, warm amber light, thin ribs, hand-cut paper silhouettes.',
  'Paper crane, folded ivory planes, cool skylight, 青花 porcelain blue.',
];
const image = createKnowledgeImageV5({
  policy,
  objects: styles.map((text) => ({
    kind: 'chunk',
    bytes: new TextEncoder().encode(text),
    meta: {},
  })),
});
const mount = {
  id: 'styles',
  path: join(root, 'styles.v5'),
  sha256: createHash('sha256').update(image.bytes).digest('hex'),
  stateRoot: image.stateRoot,
  policyPath: join(root, 'policy.json'),
  agents: ['comfyui'],
  principal,
};
const auditDir = join(root, 'audit');
const configPath = join(root, 'config.json');
await mkdir(auditDir);
await writeFile(mount.path, image.bytes);
await writeFile(mount.policyPath, JSON.stringify(policy));
await writeFile(
  configPath,
  JSON.stringify({ mounts: [mount], auditDir }, null, 2)
);
console.log(configPath);
