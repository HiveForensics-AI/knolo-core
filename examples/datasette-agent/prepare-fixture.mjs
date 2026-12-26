// Make two local dictionaries for databases whose SQL schemas look identical.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const folder = process.argv[2];
if (!folder) throw new Error('Supply a new directory for the example.');
const root = path.resolve(folder);
await mkdir(root);
const auditDir = path.join(root, 'audit');
await mkdir(auditDir);
const policyPath = path.join(root, 'policy.json');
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
const jsonFile = async (file, obj) => {
  await writeFile(file, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' });
};
await jsonFile(policyPath, policy);
const columns = [];
const mounts = [];
for (const [database, unit, text] of [
  ['legacy', 's', 'Elapsed run time in whole seconds.'],
  ['current', 'ms', 'Elapsed run time in milliseconds.'],
]) {
  const imageId = `${database}-dictionary`;
  const objects = [];
  function define(column, tag, unit, definition) {
    const field = { database, table: 'runs', column };
    if (
      !columns.some(
        (entry) => entry.imageId === imageId && entry.column === column
      )
    ) {
      columns.push({ ...field, imageId, tag });
    }
    const record = { tag, ...field, unit, definition };
    objects.push({
      kind: 'chunk',
      bytes: new TextEncoder().encode(JSON.stringify(record)),
      meta: { namespace: 'data-dictionary' },
    });
  }
  // The token is identical across both images. Only the configured scope differs.
  define('duration', 'runduration', unit, text);
  if (database === 'legacy') {
    // A real column with two incompatible dictionary records. Never pick the first.
    define('lag', 'runlag', 's', 'Queue delay in seconds.');
    define('lag', 'runlag', 'ms', 'Queue delay in milliseconds.');
  }
  const image = createKnowledgeImageV5({ policy, objects });
  const imagePath = path.join(root, `${database}.v5`);
  await writeFile(imagePath, image.bytes, { flag: 'wx' });
  mounts.push({
    id: imageId,
    path: imagePath,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath,
    agents: ['mcp'],
    principal,
  });
}
const config = path.join(root, 'knolo-mcp.json');
await jsonFile(config, { agentId: 'mcp', auditDir, maxHits: 2, mounts });
const entrypoint = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
await jsonFile(path.join(root, 'datasette.json'), {
  plugins: { 'knolo-columns': { config, entrypoint, columns } },
  databases: {
    current: { tables: { runs: { allow: { id: 'analyst' } } } },
  },
});
