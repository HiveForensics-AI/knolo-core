// Produce a disposable image on stdout. Only the smoke writes fixture files.
import { readFileSync } from 'node:fs';
import { createKnowledgeImageV5 } from '@knolo/core';

const gap = 'neutral '.repeat(240);
const texts = [
  gap + 'Annual enterprise refunds are available within 30 days.',
  'annual terms. prepaid invoicesplus. ' + gap + 'terms annual paid invoices',
];
const image = createKnowledgeImageV5({
  policy: JSON.parse(readFileSync(0, 'utf8')),
  objects: texts.map((text) => ({
    kind: 'chunk',
    bytes: new TextEncoder().encode(text),
    meta: { namespace: 'support' },
  })),
});
console.log(
  JSON.stringify({
    bytes: Buffer.from(image.bytes).toString('base64'),
    stateRoot: image.stateRoot,
  })
);
