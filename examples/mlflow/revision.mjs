// Simulate publishing a shorter refund window under the same mount name.
// Keep the old image intact so that both releases can be replayed.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const original = process.argv[2];
const dir = path.dirname(original);
const config = JSON.parse(await readFile(original, 'utf8'));
const [mount] = config.mounts;
const policy = JSON.parse(await readFile(mount.policyPath, 'utf8'));
const image = createKnowledgeImageV5({
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode(
        'Annual enterprise refunds are available within 21 days.'
      ),
      meta: { namespace: 'support' },
    },
  ],
});

mount.path = path.join(dir, 'revised.v5');
mount.stateRoot = image.stateRoot;
mount.sha256 = createHash('sha256').update(image.bytes).digest('hex');
await writeFile(mount.path, image.bytes, { flag: 'wx' });
await writeFile(path.join(dir, 'revised.json'), JSON.stringify(config), {
  flag: 'wx',
});
