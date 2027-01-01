// Writes V1-V3 packs that end with a claim graph, and the V5 image each one
// migrates to.
//
//   node conformance/packs/emit-legacy-claims.mjs          write the fixtures
//   node conformance/packs/emit-legacy-claims.mjs --check  compare them
import { readFileSync, writeFileSync } from 'node:fs';
import {
  buildPack,
  migrateV4ToV5,
  mountPack,
} from '../../packages/core/dist/index.js';

const docs = [
  { id: 'a', namespace: 'kb', text: '[Billing](https://example.test/a)' },
  { id: 'b', namespace: 'kb', text: '[Refunds](https://example.test/b)' },
];
const accented = [
  { id: 'a', text: '[Zoë](https://example.test/zoe)' },
  { id: 'b', text: '[請求書](https://example.test/invoice)' },
];

const section = (value) => {
  const bytes = Buffer.from(JSON.stringify(value, null, 1));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(bytes.length);
  return Buffer.concat([length, bytes]);
};

// Everything the TypeScript reader puts in order: no index, unsorted ids that
// look like array indexes, repeated evidence, and a field it does not know.
const loose = {
  version: 1,
  note: 'dropped',
  nodes: [
    { id: 'b', label: '  Stripe,  Inc. ', props: { z: 'last', 2: 'first' } },
    { id: '10', label: `${'Long label '.repeat(20)}end` },
    { id: '9', label: 'STRIPE inc' },
    { id: '__proto__', label: '' },
  ],
  edges: [
    { id: 'e2', from: 'b', p: 'is_a', to: '10', ts: 1.5e-7, actor: 'import' },
    {
      id: 'e1',
      from: 'b',
      p: 'is_a',
      to: '9',
      evidence: [3, 1, 3, -1, 0.5, 0],
    },
    {
      id: 'e0',
      from: '10',
      p: 'is_a',
      to: '__proto__',
      evidence: [],
      ts: 1e21,
    },
  ],
};

const plain = Buffer.from(
  await buildPack(docs, { format: 3, graph: { enabled: false } })
);
const { claimGraph } = await mountPack({
  src: await buildPack(accented, { format: 3 }),
});
const PACKS = {
  'legacy-v3-claims': await buildPack(docs, { format: 3 }),
  'legacy-v3-claims-after-semantic': await buildPack(docs, {
    format: 3,
    semantic: {
      enabled: true,
      modelId: 'fixture',
      embeddings: docs.map((_, index) => new Float32Array([1, index])),
    },
  }),
  'legacy-v3-claims-unicode-labels': Buffer.concat([
    plain,
    section(claimGraph),
  ]),
  'legacy-v3-claims-without-index': Buffer.concat([plain, section(loose)]),
};

const check = process.argv.includes('--check');
for (const [name, bytes] of Object.entries(PACKS)) {
  const pack = Buffer.from(bytes);
  const { image } = await migrateV4ToV5(pack);
  const files = {
    [`${name}.fixture.base64`]: pack,
    [`../v5/migrated-${name}.fixture.base64`]: Buffer.from(image),
  };
  for (const [file, content] of Object.entries(files)) {
    const url = new URL(file, import.meta.url);
    const text = `${content.toString('base64')}\n`;
    if (!check) writeFileSync(url, text);
    else if (readFileSync(url, 'utf8') !== text)
      throw new Error(
        `${file} is out of date. Run this script without --check.`
      );
  }
}
console.log(
  `${check ? 'Checked' : 'Wrote'} ${Object.keys(PACKS).length} packs.`
);
