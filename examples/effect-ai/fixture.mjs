// Original, fictional tool-library pickup information for two branches.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

export async function fixture(root) {
  const auditDir = join(root, 'audit');
  await mkdir(auditDir);
  const principal = 'library:reader';
  const mounts = [];
  for (const [id, text, agents, read] of [
    ['west', 'Drill pickup · 서쪽 창구 W3', ['desk'], true],
    ['east', 'Drill pickup · 동쪽 창구 E7', ['desk'], true],
    ['depot', 'Drill pickup · storage room', ['clerk'], true],
    ['index', 'Drill pickup · catalog only', ['desk'], false],
  ]) {
    const rules = (read ? ['query', 'read'] : ['query']).map((action) => ({
      action,
      effect: 'allow',
      principal,
      kind: 'chunk',
    }));
    const policy = { version: 1, default: 'deny', rules };
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(text),
          meta: { namespace: 'tools' },
        },
      ],
    });
    const path = join(root, id + '.v5');
    const policyPath = join(root, id + '.policy.json');
    await writeFile(path, image.bytes, { flag: 'wx' });
    await writeFile(policyPath, JSON.stringify(policy), { flag: 'wx' });
    mounts.push({
      id,
      agents,
      path,
      principal,
      policyPath,
      stateRoot: image.stateRoot,
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
    });
  }
  return { auditDir, mounts };
}
