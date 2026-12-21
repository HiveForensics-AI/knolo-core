// Build the CBOR Knowledge Pack from the checked-in source notes.
// Writes verification/knowledge.v5 and verification/pins.json.
// Usage: node examples/cbor-pack/build.mjs
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const policy = JSON.parse(
  readFileSync(path.join(here, 'verification/policy.json'), 'utf8')
);
const encoder = new TextEncoder();
const sourceDir = path.join(here, 'sources');
const objects = readdirSync(sourceDir)
  .filter((name) => name.endsWith('.md'))
  .sort()
  .map((name) => ({
    kind: 'chunk',
    bytes: encoder.encode(readFileSync(path.join(sourceDir, name), 'utf8')),
    meta: { source: `sources/${name}` },
  }));
const image = createKnowledgeImageV5({
  actor: 'cbor-pack',
  sequence: 1,
  objects,
  policy,
});
writeFileSync(path.join(here, 'verification/knowledge.v5'), image.bytes);
const sha256 = createHash('sha256').update(image.bytes).digest('hex');
writeFileSync(
  path.join(here, 'verification/pins.json'),
  `${JSON.stringify(
    {
      sha256,
      stateRoot: image.stateRoot,
      format: 'knolo-pack-pin-1',
      name: 'cbor-spec-pack',
      license: 'Apache-2.0',
    },
    null,
    2
  )}\n`
);
console.log(JSON.stringify({ stateRoot: image.stateRoot, sha256, objects: objects.length }, null, 2));
