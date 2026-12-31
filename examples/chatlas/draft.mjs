import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createKnowledgeImageV5 } from '@knolo/core';

const [policyPath, output] = process.argv.slice(2);
const policy = JSON.parse(await readFile(policyPath, 'utf8'));
const bytes = Buffer.from(
  [
    '# Remboursements – épreuve',
    '',
    'Annual enterprise refunds are available within 14 days.',
    'Monthly plans are available within 30 days.',
    'Archive requests take 114 days.',
    'Incomplete note without a terminator.',
  ].join('\r\n')
);
const image = createKnowledgeImageV5({
  policy,
  objects: [{ kind: 'chunk', bytes, meta: { source: 'refunds.md' } }],
});
await writeFile(output, image.bytes, { flag: 'wx' });
console.log(
  JSON.stringify({
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
  })
);
