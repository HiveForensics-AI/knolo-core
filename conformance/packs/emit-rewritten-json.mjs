// Writes packs whose JSON sections are laid out differently from what
// `buildPack` writes, and the V5 image each one migrates to.
//
//   node conformance/packs/emit-rewritten-json.mjs          write the fixtures
//   node conformance/packs/emit-rewritten-json.mjs --check  compare them
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { migrateV4ToV5 } from '../../packages/core/dist/index.js';

const digest = (bytes) =>
  `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
const u32 = (value) => {
  const out = Buffer.alloc(4);
  out.writeUInt32LE(value);
  return out;
};

/** The layout of Python's `json.dumps`: spaced separators, ASCII only. */
function pythonJson(value) {
  if (Array.isArray(value)) return `[${value.map(pythonJson).join(', ')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).map(
      ([key, item]) => `${pythonJson(key)}: ${pythonJson(item)}`
    );
    return `{${entries.join(', ')}}`;
  }
  return JSON.stringify(value).replace(
    /[\u007f-\uffff]/gu,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

const agents = {
  version: 1,
  agents: [
    {
      id: 'support',
      version: 1,
      systemPrompt: [
        'Réponds en "français".',
        'Keep {braces} and "version": 2',
      ],
      retrievalDefaults: { namespace: ['kb'] },
    },
  ],
};
const chunks = [
  { text: 'Alpha beta', heading: null, docId: 'a', namespace: 'kb', len: 2 },
  { text: 'Beta gamma', heading: null, docId: 'b', namespace: 'kb', len: 2 },
];
const lexicon = [
  ['alpha', 1],
  ['beta', 2],
  ['gamma', 3],
];
// term, then (block + 1, positions..., 0) for each block, then 0
const postings = [1, 1, 1, 0, 0, 2, 1, 2, 0, 2, 1, 0, 0, 3, 2, 2, 0, 0];
const stats = { docs: 2, blocks: 2, terms: 3, avgBlockLen: 2 };

function legacyPack(metadata, write) {
  const json = (value) => {
    const bytes = Buffer.from(write(value));
    return [u32(bytes.length), bytes];
  };
  return Buffer.concat([
    ...json(metadata),
    ...json(lexicon),
    u32(postings.length),
    ...postings.map(u32),
    ...json(chunks),
  ]);
}

function v4Pack(metadata, write, entryOf = (entry) => entry) {
  const manifest = Buffer.from(write({ version: 4, sources: [] }));
  const sections = [
    ['metadata', 'json', Buffer.from(write(metadata))],
    ['lexicon', 'json', Buffer.from(write(lexicon))],
    ['postings', 'raw', Buffer.concat(postings.map(u32))],
    ['chunks', 'json', Buffer.from(write(chunks))],
    ['manifest', 'json', manifest],
  ];
  let headerLength = 0;
  let directory = Buffer.alloc(0);
  // Offsets are part of the directory text, so its length has to settle.
  for (let next = 192; next !== headerLength;) {
    headerLength = next;
    let offset = headerLength;
    directory = Buffer.from(
      write(
        sections.map(([name, encoding, bytes]) => {
          const entry = {
            name,
            schema: 1,
            encoding,
            required: true,
            capabilities: [],
            offset,
            length: bytes.length,
            digest: digest(bytes),
          };
          offset += bytes.length;
          return entryOf(entry);
        })
      )
    );
    next = 192 + manifest.length + directory.length;
  }
  const body = Buffer.concat(sections.map(([, , bytes]) => bytes));
  const header = Buffer.alloc(192);
  header.write('KNLOV4\0\0', 0, 'latin1');
  header.writeUInt16LE(4, 8);
  header.writeUInt32LE(headerLength, 12);
  header.writeUInt32LE(sections.length, 16);
  header.writeUInt32LE(manifest.length, 20);
  header.writeUInt32LE(directory.length, 24);
  header.write(digest(manifest), 32, 'latin1');
  header.write(digest(body), 112, 'latin1');
  return Buffer.concat([header, manifest, directory, body]);
}

const PACKS = {
  // The registry has a `version` of its own, before the version of the pack.
  'legacy-v3-agents-first': legacyPack(
    { agents, stats, version: 3 },
    JSON.stringify
  ),
  'legacy-v3-python-json': legacyPack(
    { version: 3, stats, agents },
    pythonJson
  ),
  'v4-python-json': v4Pack({ version: 4, stats, agents }, pythonJson),
  'v4-directory-name-last': v4Pack(
    { version: 4, stats },
    JSON.stringify,
    ({ name, ...entry }) => ({ ...entry, name })
  ),
};

const check = process.argv.includes('--check');
for (const [name, pack] of Object.entries(PACKS)) {
  const { image } = await migrateV4ToV5(pack);
  const files = {
    [`${name}.fixture.base64`]: pack,
    [`../v5/migrated-${name}.fixture.base64`]: Buffer.from(image),
  };
  for (const [file, bytes] of Object.entries(files)) {
    const url = new URL(file, import.meta.url);
    const text = `${bytes.toString('base64')}\n`;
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
