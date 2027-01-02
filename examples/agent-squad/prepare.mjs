// Fictional tile sets. Each collection has its own image and one record per object.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const dir = path.resolve(process.argv[2]);
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal: 'mcp:reader',
    kind: 'chunk',
  })),
};

function row(kit, revision, amber, blue, note = 'shelf memo') {
  return { kit, revision, pieces: { amber, blue }, note };
}

const records = {
  checklist: [
    row('ROOK17', 2, 4, 2),
    row('TERN41', 1, 5, 0),
    row('LARK08', 4, 1, 2),
    row('IBIS20', 1, 2, 2),
    row('WREN33', 1, 3, 3),
  ],
  count: [
    row('ROOK17', 2, 3, 3, '复点 · shelf memo'),
    row('TERN41', 1, 5, 0),
    row('LARK08', 3, 1, 2),
    row('WREN33', 1, 3, 3),
    row('WREN33', 1, 3, 2),
    row('SPARE9', 1, 4, 2, 'Stored next to ROOK17'),
  ],
};

const auditDir = path.join(dir, 'audit');
const policyPath = path.join(dir, 'policy.json');
await mkdir(auditDir, { recursive: true });
const write = (file, bytes) => writeFile(file, bytes, { flag: 'wx' });
await write(policyPath, JSON.stringify(policy));
const mounts = [];
for (const [id, rows] of Object.entries(records)) {
  const objects = rows.map((record) => ({
    kind: 'chunk',
    bytes: Buffer.from(JSON.stringify(record)),
    meta: { namespace: id },
  }));
  const image = createKnowledgeImageV5({ objects, policy });
  const file = path.join(dir, id + '.v5');
  await write(file, image.bytes);
  mounts.push({
    id,
    path: file,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath,
    principal: 'mcp:reader',
    agents: ['mcp'],
  });
}
await write(
  path.join(dir, 'config.json'),
  JSON.stringify({ agentId: 'mcp', auditDir, maxHits: 12, mounts })
);
