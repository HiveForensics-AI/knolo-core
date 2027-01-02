// Regenerates examples/langgraph/image.v5 and examples/langgraph/pins.json from
// the fixture chunks below. The example never searches an unpinned image: the
// sha256 and state root in pins.json are checked before any retrieval.
// Usage: node examples/langgraph/prepare.mjs
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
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
      principal: 'langgraph:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'langgraph:reader',
      kind: 'chunk',
    },
  ],
};

const chunks = [
  {
    text: 'Annual enterprise refunds are processed within 30 days of the invoice date.',
    meta: { namespace: 'support', source: 'refunds.md' },
  },
  {
    text: 'A LangGraph node records the receipt id of every Knolo retrieval it performs.',
    meta: { namespace: 'support', source: 'receipts.md' },
  },
  {
    text: 'Knolo pins a Knowledge Image by sha256 and state root before it is queried.',
    meta: { namespace: 'support', source: 'pinning.md' },
  },
];

const image = createKnowledgeImageV5({
  policy,
  objects: chunks.map(({ text, meta }) => ({
    kind: 'chunk',
    bytes: encoder.encode(text),
    meta,
  })),
});

const sha256 = createHash('sha256').update(image.bytes).digest('hex');
await writeFile(path.join(here, 'image.v5'), image.bytes);
await writeFile(
  path.join(here, 'pins.json'),
  `${JSON.stringify({ sha256, stateRoot: image.stateRoot }, null, 2)}\n`
);
process.stdout.write(`${sha256}\n${image.stateRoot}\n`);
