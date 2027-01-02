// Builds the two pinned synthetic Knowledge Images used by the Hermes example.
// Usage (from the repository root, after `npm run build --workspace @knolo/core`):
//   node examples/hermes-agent/prepare.mjs
// Writes v1.v5, v2.v5, policy.json and pins.json next to this file.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const here = path.dirname(fileURLToPath(import.meta.url));
const encoder = new TextEncoder();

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

const pins = {};
for (const version of ['v1', 'v2']) {
  const dir = path.join(here, 'fixtures', version);
  const names = (await readdir(dir)).filter((n) => n.endsWith('.md')).sort();
  const objects = [];
  for (const name of names) {
    const text = await readFile(path.join(dir, name), 'utf8');
    objects.push({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: { namespace: 'harbor-lamp', source: name, revision: version },
    });
  }
  const image = createKnowledgeImageV5({ policy, objects });
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  await writeFile(path.join(here, `${version}.v5`), image.bytes);
  pins[version] = { sha256, stateRoot: image.stateRoot };
}

await writeFile(
  path.join(here, 'policy.json'),
  `${JSON.stringify(policy, null, 2)}\n`
);
await writeFile(
  path.join(here, 'pins.json'),
  `${JSON.stringify(pins, null, 2)}\n`
);
process.stdout.write(`${JSON.stringify(pins, null, 2)}\n`);
